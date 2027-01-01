-- #3050: an athlete who leaves a final leaves a hole in the podiums that named them. The player is
-- told, in the app and once by push, as long as the podium can still change.
--
-- - private.podium_gaps: every pick of a saved podium that could not be saved any more, its athlete
--   being off the start list (#3049) or no longer among the athletes proposed. « Autre athlète »
--   (null) is never a gap. Readers keep the finals not locked yet.
-- - Its reason, « withdrawn » or « not_qualified », is never a health one. A final without rounds:
--   withdrawn. With rounds, an athlete who beat in their last round somebody still in the final had
--   qualified: withdrawn. Any other did not qualify.
-- - my_podium_gaps(): those of the signed-in player only.
-- - private.podium_gap_due: the push, family « Pronos oubliés ». One per player and final, whatever
--   leaves later; not guaranteed, so it counts in the limit of 3 a day and is dropped past it. Never
--   to a suspended player, who cannot change a podium.
create view private.podium_gaps as
select p.user_id, p.event_id, e.lock_at, pick.place, pick.athlete_id, a.name::text as name,
  case
    when not exists (select 1 from private.rounds_before(e.id)) then 'withdrawn'
    when exists (
      select 1
      from results mine
      join results behind on behind.event_id = mine.event_id and behind.rank > mine.rank
      join entries en on en.event_id = e.id and en.athlete_id = behind.athlete_id
      join events r on r.id = mine.event_id and r.parent_id = e.id
      where mine.athlete_id = pick.athlete_id
        and not exists (select 1 from entry_withdrawals w
                        where w.event_id = e.id and w.athlete_id = behind.athlete_id)
    ) then 'withdrawn'
    else 'not_qualified'
  end as reason
from predictions p
join events e on e.id = p.event_id and e.cancelled_at is null
join competitions c on c.id = e.competition_id
cross join lateral (values (1, p.p1), (2, p.p2), (3, p.p3)) as pick(place, athlete_id)
join athletes a on a.id = pick.athlete_id
where not exists (select 1 from entries en
                  where en.event_id = e.id and en.athlete_id = pick.athlete_id)
   or exists (select 1 from entry_withdrawals w
              where w.event_id = e.id and w.athlete_id = pick.athlete_id)
   -- Odds not set (yet, or again) propose nobody: no hole because of them.
   or (c.odds_enabled
       and exists (select 1 from event_odds o where o.event_id = e.id)
       and not exists (select 1 from event_odds o
                       where o.event_id = e.id and o.athlete_id = pick.athlete_id));
revoke all on private.podium_gaps from public, anon, authenticated;

create function my_podium_gaps()
returns table (event_id uuid, athlete_id uuid, name text, reason text)
language sql stable security definer set search_path = public as $$
  select g.event_id, g.athlete_id, g.name, g.reason
  from private.podium_gaps g
  where g.user_id = (select auth.uid()) and g.lock_at > now()
  order by g.event_id, g.place
$$;
revoke execute on function my_podium_gaps() from public, anon;
grant execute on function my_podium_gaps() to authenticated;

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done', 'mercato_open',
                  'admin_push', 'replacement_invite', 'replacement_notice', 'replacement_done',
                  'league_admin', 'title_change', 'podium_gap'));

create function private.podium_gap_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  with gaps as (
    select g.user_id, g.event_id,
      jsonb_agg(jsonb_build_object('name', g.name, 'reason', g.reason) order by g.place) as athletes
    from private.podium_gaps g
    join profiles p on p.id = g.user_id and p.blocked_at is null
    left join reminder_settings r on r.user_id = g.user_id
    where g.lock_at > p_now
      and coalesce(r.forgotten, true)
      and exists (select 1 from push_subscriptions s where s.user_id = g.user_id)
      and not exists (select 1 from reminder_log l
                      where l.user_id = g.user_id and l.kind = 'podium_gap'
                        and l.ref = g.event_id::text)
    group by g.user_id, g.event_id
  ),
  open_events as materialized (
    select e.* from events e
    where e.id in (select g.event_id from gaps g) and is_predictable(e.id)
  )
  select g.user_id, 'podium_gap', (e.lock_at at time zone 'Europe/Paris')::date, e.id::text,
    jsonb_build_object('event', jsonb_build_object('slug', e.slug, 'discipline', e.discipline,
                         'gender', e.gender, 'lock_at', e.lock_at),
                       'athletes', g.athletes)
  from gaps g
  join open_events e on e.id = g.event_id
  where not private.is_suspended(g.user_id)
$$;
revoke execute on function private.podium_gap_due(timestamptz) from public, anon, authenticated;

-- push_judged, from its definition in force, with the podiums to complete.
do $$
declare
  v_def text := pg_get_functiondef('private.push_judged(timestamptz)'::regprocedure);
  v_last text := 'select * from private.manager_title_due(p_now)) m';
begin
  if (length(v_def) - length(replace(v_def, v_last, ''))) / length(v_last) <> 1 then
    raise exception 'passage not found once: %', v_last;
  end if;
  execute replace(v_def, v_last, 'select * from private.manager_title_due(p_now)
          union all
          select * from private.podium_gap_due(p_now)) m');
end $$;
