-- A final that did not take place (#2302): the admin cancels it, players keep their podium and score
-- 0, the league jokers go back to the hands, and « Rétablir » undoes it all. A cancelled event is
-- « finished » (the readers of the status go on without it) with a time and a reason.

alter table events
  add column cancelled_at timestamptz,
  add column cancel_reason text,
  add column cancel_note text,
  add constraint events_cancellation check (
    case when cancelled_at is null then cancel_reason is null and cancel_note is null
         else status = 'finished'
              and coalesce(cancel_reason in ('weather', 'no_finisher', 'withdrawn', 'other'), false)
              and (cancel_reason = 'other') = (cancel_note is not null)
              and (cancel_note is null or char_length(btrim(cancel_note)) between 1 and 80)
    end);
comment on column events.cancel_note is 'The reason written by the admin (« other »), read by the players.';

-- A card given back by a cancellation keeps its row, so that restoring the event puts it down again.
alter table league_joker_plays add column returned_at timestamptz;
drop index league_joker_plays_once;
create unique index league_joker_plays_once on league_joker_plays (league_id, user_id, kind)
  where kind <> all (array['sabotage', 'chrono']) and returned_at is null;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check check (action in (
  'set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
  'edit_competition', 'set_odds', 'set_rule', 'moderate_league', 'moderate_player',
  'create_discipline', 'moderate_club', 'set_manager_rules', 'set_performances',
  'run_manager_scoring', 'lock_event', 'reopen_event', 'set_season_cutover', 'review_suggestion',
  'set_joker', 'publish_competition', 'set_race_history', 'apply_manager_prices',
  'set_club_min_players', 'edit_discipline_sheet', 'exclude_from_ranking', 'dismiss_podium_flag',
  'set_trophy_witness', 'set_pentathlon_answer', 'rank_pentathlon', 'set_national_selection',
  'cut_joker', 'cancel_joker_cut', 'restore_joker', 'admin_sign_in', 'add_admin', 'remove_admin',
  'search_email', 'export_personal_data', 'delete_discipline', 'sign_out_player', 'cancel_event',
  'restore_event'));

-- Finished everywhere ---------------------------------------------------------------------------------

-- The status of a cancelled event is not the one of its results.
create or replace function private.sync_event_status()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_event uuid := coalesce(new.event_id, old.event_id);
begin
  update events
     set status = case when exists (select 1 from results where event_id = v_event)
                       then 'finished'::event_status else 'upcoming'::event_status end
   where id = v_event and cancelled_at is null;
  return null;
end $$;

create or replace function private.event_scored(p_event uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from score_events s where s.event_id = p_event)
      or exists (select 1 from events e where e.id = p_event and e.cancelled_at is not null)
      or exists (select 1 from events e where e.id = p_event and e.status = 'finished'
                   and not exists (select 1 from predictions p where p.event_id = p_event))
$$;

create or replace function private.competition_complete(p_competition uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from events e
                     where e.competition_id = p_competition and e.cancelled_at is null
                       and not exists (select 1 from results r where r.event_id = e.id))
$$;

-- No podium, no « prono oublié ».
create or replace function public.is_predictable(p_event uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select e.round = 'final'
     and not c.is_draft
     and e.cancelled_at is null
     and not exists (select 1 from events r where r.parent_id = e.id and r.status <> 'finished')
     and (not c.odds_enabled or exists (select 1 from event_odds o where o.event_id = e.id))
  from events e join competitions c on c.id = e.competition_id where e.id = p_event
$$;

create or replace function private.league_has_event_to_predict(p_league uuid)
returns boolean
language sql
 STABLE set search_path = public as $$
  select not exists (select 1 from leagues l where l.id = p_league and l.closed_at is not null)
     and (not exists (select 1 from league_competitions lc where lc.league_id = p_league)
          or exists (
            select 1 from league_competitions lc
            where lc.league_id = p_league
              and (exists (select 1 from events e where e.competition_id = lc.competition_id
                           and e.lock_at > now() and e.cancelled_at is null)
                   or not exists (select 1 from events e
                                  where e.competition_id = lc.competition_id))
          ))
$$;

-- The recap of the evening leaves without the cancelled finals; none when all of them are.
create or replace function private.prediction_reminder_due(p_now timestamp with time zone DEFAULT now())
returns TABLE(user_id uuid, kind text, evening text, payload jsonb, devices jsonb)
language sql stable security definer set search_path = public as $$
  with players as (
    -- Not blocked, with a device.
    select p.id as user_id,
      coalesce(r.forgotten, true) as forgotten,
      coalesce(r.evening_results, true) as evening_results,
      coalesce(r.lead_minutes, 60) as lead_minutes
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
  ),
  missing as (
    -- Predictable finals locking within the lead, without the player's podium, in a competition
    -- they play or one of their leagues counts, on an evening not reminded yet.
    select pl.user_id, e.slug, e.discipline, e.gender, e.lock_at,
      (e.lock_at at time zone 'Europe/Paris')::date as evening
    from players pl
    join events e on e.lock_at > p_now
                 and e.lock_at <= p_now + make_interval(mins => pl.lead_minutes)
    where pl.forgotten
      and is_predictable(e.id)
      and (exists (select 1 from predictions p
                   where p.user_id = pl.user_id and p.competition_id = e.competition_id)
           or exists (select 1 from league_members lm
                      join league_competitions lc on lc.league_id = lm.league_id
                      where lm.user_id = pl.user_id and lc.competition_id = e.competition_id))
      and not exists (select 1 from predictions p where p.user_id = pl.user_id and p.event_id = e.id)
      and not exists (select 1 from reminder_log l
                      where l.user_id = pl.user_id and l.kind = 'forgotten'
                        and l.evening = (e.lock_at at time zone 'Europe/Paris')::date)
  ),
  forgotten as (
    -- One message for all of them; the first evening only if the window spans two.
    select distinct on (g.user_id) g.user_id, g.evening, g.payload
    from (
      select m.user_id, m.evening,
        jsonb_build_object('events', jsonb_agg(jsonb_build_object(
          'slug', m.slug, 'discipline', m.discipline, 'gender', m.gender, 'lock_at', m.lock_at)
          order by m.lock_at, m.slug)) as payload
      from missing m
      group by m.user_id, m.evening
    ) g
    order by g.user_id, g.evening
  ),
  evening_predictions as (
    -- The finals the player predicted on the last evenings, with their points once computed; a
    -- cancelled one has none to wait for (#2302).
    select pl.user_id, (e.starts_at at time zone 'Europe/Paris')::date as evening,
      e.competition_id, e.starts_at, se.points, se.created_at as scored_at
    from players pl
    join predictions pr on pr.user_id = pl.user_id
    join events e on e.id = pr.event_id
    left join score_events se
      on se.user_id = pl.user_id and se.event_id = e.id and se.source = 'prediction'
    where pl.evening_results and e.cancelled_at is null
      and (e.starts_at at time zone 'Europe/Paris')::date
          >= (p_now at time zone 'Europe/Paris')::date - 2
      and e.starts_at <= p_now + interval '2 days'
  ),
  recap as (
    -- Every final of the evening has its points, the last ones computed less than 24 hours ago.
    select ep.user_id, ep.evening, sum(ep.points)::int as points, count(*)::int as finals,
      (array_agg(ep.competition_id order by ep.starts_at desc))[1] as competition_id
    from evening_predictions ep
    where not exists (select 1 from reminder_log l
                      where l.user_id = ep.user_id and l.kind = 'recap' and l.evening = ep.evening)
    group by ep.user_id, ep.evening
    having bool_and(ep.points is not null) and max(ep.scored_at) > p_now - interval '24 hours'
  ),
  league_scores as (
    -- What counts in a league on the last evenings, for each member: the predictions they added
    -- to it, with their points (joker included), on events locked after they joined.
    select lp.league_id, lp.user_id, (e.starts_at at time zone 'Europe/Paris')::date as evening,
      e.slug, e.starts_at, coalesce((s.detail -> 'jokers' ->> jp.kind)::int, s.points) as points
    from league_predictions lp
    join league_members m on m.league_id = lp.league_id and m.user_id = lp.user_id
    join profiles p on p.id = lp.user_id and p.blocked_at is null
    join events e on e.id = lp.event_id and e.lock_at >= m.joined_at
    join league_competitions lc on lc.league_id = lp.league_id
                               and lc.competition_id = e.competition_id
    join score_events s on s.user_id = lp.user_id and s.event_id = lp.event_id
                       and s.source = 'prediction'
    left join league_joker_plays jp on jp.league_id = lp.league_id and jp.user_id = lp.user_id
                                   and jp.event_id = lp.event_id
    where (e.starts_at at time zone 'Europe/Paris')::date
          >= (p_now at time zone 'Europe/Paris')::date - 2
      and e.starts_at <= p_now + interval '2 days'
  ),
  league_sizes as (
    -- Members of each league a final of the evening was added to, counted once (#1859).
    select x.league_id, count(*) as members
    from league_members x
    where x.league_id in (select ls.league_id from league_scores ls)
    group by x.league_id
  ),
  main_league as (
    -- The league with the most members among those the player added a final of the evening to,
    -- the oldest on a tie, with the last of those finals.
    select distinct on (r.user_id, r.evening) r.user_id, r.evening, l.id, l.name, ls.slug
    from recap r
    join league_scores ls on ls.user_id = r.user_id and ls.evening = r.evening
    join leagues l on l.id = ls.league_id
    join league_sizes sz on sz.league_id = l.id
    order by r.user_id, r.evening, sz.members desc, l.created_at, l.id,
      ls.starts_at desc, ls.slug desc
  ),
  league_evening_ranks as (
    -- Each member's place in a main league on the evening, among the members who scored there:
    -- ranked once per league and evening, not once per player (#1859).
    select y.league_id, y.evening, y.user_id,
      (rank() over (partition by y.league_id, y.evening order by y.points desc))::int as rank,
      (count(*) over (partition by y.league_id, y.evening))::int as players
    from (select ls.league_id, ls.evening, ls.user_id, sum(ls.points) as points
          from league_scores ls
          where (ls.league_id, ls.evening) in (select ml.id, ml.evening from main_league ml)
          group by ls.league_id, ls.evening, ls.user_id) y
  ),
  league_ranks as (
    -- The player's place in their main league on the evening.
    select ml.user_id, ml.evening, x.rank, x.players
    from main_league ml
    join league_evening_ranks x
      on x.league_id = ml.id and x.evening = ml.evening and x.user_id = ml.user_id
  ),
  competition_ranks as (
    -- Each player's place in the competition of a recap, among the players who scored there
    -- (blocked ones left out): ranked once per competition, not once per player (#1859).
    select se.competition_id, se.user_id,
      (rank() over (partition by se.competition_id order by sum(se.points) desc))::int as rank,
      (count(*) over (partition by se.competition_id))::int as players
    from score_events se
    join profiles p on p.id = se.user_id
    where se.competition_id in (select r.competition_id from recap r) and p.blocked_at is null
    group by se.competition_id, se.user_id
  ),
  due as (
    select f.user_id, 'forgotten'::text as kind, f.evening, f.payload from forgotten f
    union all
    select r.user_id, 'recap', r.evening,
      jsonb_build_object('points', r.points, 'finals', r.finals, 'competition_slug', c.slug,
                         'competition_name', c.name, 'rank', rk.rank, 'players', rk.players,
                         'league_id', ml.id, 'league_name', ml.name, 'league_event_slug', ml.slug,
                         'league_rank', lr.rank, 'league_players', lr.players)
    from recap r
    join competitions c on c.id = r.competition_id
    left join main_league ml on ml.user_id = r.user_id and ml.evening = r.evening
    left join league_ranks lr on lr.user_id = r.user_id and lr.evening = r.evening
    left join competition_ranks rk
      on rk.competition_id = r.competition_id and rk.user_id = r.user_id
  )
  select d.user_id, d.kind, d.evening::text, d.payload,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
     from push_subscriptions s where s.user_id = d.user_id)
  from due d
  order by d.user_id, d.kind, d.evening
$$;

-- « Battez FrenchTrack »: a cancelled final is not a challenge any more.
create or replace function public.frenchtrack_challenges(p_year integer)
returns TABLE(event_id uuid, slug text, discipline text, gender character, starts_at timestamp with time zone, lock_at timestamp with time zone, points integer, mine integer, scored_at timestamp with time zone, scores integer[])
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.id, e.slug, e.discipline, e.gender, e.starts_at, e.lock_at,
           case when e.lock_at <= now() then f.points end,
           case when e.lock_at <= now() and f.points is not null then
             (select s.points from score_events s
              where s.event_id = e.id and s.source = 'prediction' and s.user_id = auth.uid())
           end,
           case when e.lock_at <= now() and f.points is not null then f.scored_at end,
           case when e.lock_at <= now() and f.points is not null then
             array(select s.points from score_events s
                   where s.event_id = e.id and s.source = 'prediction'
                     and not private.is_blocked(s.user_id)
                   order by s.points)
           else '{}'::int[] end
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    join competitions c on c.id = e.competition_id
    where season_of((e.starts_at at time zone 'Europe/Paris')::date) = p_year
      and not c.is_draft
      and e.cancelled_at is null
    order by e.starts_at, e.id;
end $$;

-- Manager › Points: a cancellation changes the scores as a results sheet does.
create or replace function public.admin_manager_score_runs()
returns TABLE(competition_slug text, competition_name text, computed_at timestamp with time zone, teams integer, results_after integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the Manager computations' using errcode = '42501';
  end if;
  return query
    with runs as (
      select s.competition_id, max(s.computed_at) as at, count(*)::int as teams
      from manager_scores s
      group by s.competition_id
    )
    select c.slug, c.name, r.at, r.teams,
           (select count(distinct a.event_id)::int
            from admin_actions a
            join events e on e.id = a.event_id
            where a.action in ('set_performances', 'cancel_event', 'restore_event') and e.competition_id = c.id and a.at > r.at)
    from runs r
    join competitions c on c.id = r.competition_id
    order by r.at desc, c.slug;
end $$;

-- The jokers ------------------------------------------------------------------------------------------

create or replace function private.joker_given_back(p_league uuid, p_user uuid, p_event uuid, p_kind text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_joker_plays p
                 where p.league_id = p_league and p.user_id = p_user and p.event_id = p_event
                   and p.kind = p_kind and p.returned_at is not null)
      or case p_kind
           when 'sabotage' then private.sabotage_missed(p_league, p_user, p_event)
           when 'chrono' then private.chrono_given_back(p_league, p_user, p_event)
           else false
         end
$$;

create or replace function private.sabotaged_due(p_now timestamp with time zone DEFAULT now())
returns TABLE(user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select jp.target_id, 'sabotaged'::text, (e.lock_at at time zone 'Europe/Paris')::date,
    jp.league_id || ':' || jp.event_id || ':' || jp.target_id,
    -- Never the saboteur: their name falls with the results, in the feed.
    jsonb_build_object('league_id', jp.league_id, 'league_name', l.name,
                       'event', jsonb_build_object('slug', e.slug, 'discipline', e.discipline,
                                                   'gender', e.gender))
  from league_joker_plays jp
  join events e on e.id = jp.event_id
  join leagues l on l.id = jp.league_id
  join profiles p on p.id = jp.target_id
  left join reminder_settings r on r.user_id = jp.target_id
  where jp.kind = 'sabotage' and jp.returned_at is null
    and e.lock_at <= p_now and e.lock_at > p_now - interval '24 hours'
    and not private.sabotage_missed(jp.league_id, jp.user_id, jp.event_id)
    and exists (select 1 from league_members m
                where m.league_id = jp.league_id and m.user_id = jp.target_id)
    and p.blocked_at is null
    and coalesce(r.trash_talk, true)
    and exists (select 1 from push_subscriptions s where s.user_id = jp.target_id)
    and not exists (select 1 from reminder_log g
                    where g.user_id = jp.target_id and g.kind = 'sabotaged'
                      and g.ref = jp.league_id || ':' || jp.event_id || ':' || jp.target_id)
$$;

-- Refused while cancelled -----------------------------------------------------------------------------

create or replace function public.enforce_prediction_lock()
returns trigger
language plpgsql set search_path = public as $$
declare
  v_lock timestamptz;
  v_comp uuid;
  v_odds boolean;
  v_cancelled timestamptz;
begin
  select e.lock_at, e.competition_id, c.odds_enabled, e.cancelled_at
  into v_lock, v_comp, v_odds, v_cancelled
  from events e join competitions c on c.id = e.competition_id where e.id = new.event_id;
  if v_cancelled is not null then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  if now() >= v_lock then
    raise exception 'prediction locked: the event has started' using errcode = 'P0001';
  end if;
  if not is_predictable(new.event_id) then
    raise exception 'prediction not open: earlier rounds or odds missing' using errcode = 'FT001';
  end if;
  if not v_odds and num_nulls(new.p1, new.p2, new.p3) > 0 then
    raise exception 'another athlete is only offered with odds' using errcode = 'FT006';
  end if;
  if v_odds and exists (
    select 1 from unnest(array[new.p1, new.p2, new.p3]) as pick(athlete_id)
    where pick.athlete_id is not null
      and not exists (select 1 from event_odds o
                      where o.event_id = new.event_id and o.athlete_id = pick.athlete_id)
  ) then
    raise exception 'athlete not proposed for this event' using errcode = 'FT006';
  end if;
  new.competition_id := v_comp;
  new.updated_at := now();
  return new;
end $$;

-- A podium posed on an event cancelled before its lock stays too.
drop policy delete_own_before_lock on predictions;
create policy delete_own_before_lock on predictions for delete to authenticated
  using (user_id = (select auth.uid())
         and exists (select 1 from events e
                     where e.id = predictions.event_id and e.lock_at > now()
                       and e.cancelled_at is null));

create or replace function public.admin_set_performances(p_event uuid, p_lines jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can enter performances' using errcode = '42501';
  end if;
  if exists (select 1 from events where id = p_event and cancelled_at is not null) then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  delete from event_performances where event_id = p_event;
  insert into event_performances (event_id, athlete_id, status, place, mark, records)
  select p_event, (l ->> 'athlete_id')::uuid, coalesce(l ->> 'status', 'ok'),
         (l ->> 'place')::int, nullif(btrim(l ->> 'mark'), ''),
         array(select jsonb_array_elements_text(coalesce(l -> 'records', '[]'::jsonb)))
  from jsonb_array_elements(p_lines) as l;
  -- The podium of the predictions, drawn from the sheet.
  delete from results where event_id = p_event;
  insert into results (event_id, athlete_id, rank, mark)
  select event_id, athlete_id, place, mark
  from event_performances
  where event_id = p_event and status = 'ok' and place between 1 and 3;
  perform private.log_admin_action('set_performances', p_event, p_lines);
  perform private.lock_event_on_result(p_event);
end $$;

-- Results, performances and jokers, whatever the way they are written. The event is locked for the
-- transaction: a cancellation at the same time waits, or is seen here. An athlete withdrawn from the
-- start list may still be noted « dns ».
create function private.refuse_cancelled_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from events where id = new.event_id and cancelled_at is null for key share;
  if not found and exists (select 1 from events where id = new.event_id) then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  return new;
end $$;
revoke execute on function private.refuse_cancelled_event() from public, anon, authenticated;

create trigger trg_refuse_cancelled_event before insert on results
  for each row execute function private.refuse_cancelled_event();
create trigger trg_refuse_cancelled_event before insert on event_performances
  for each row when (new.status <> 'dns') execute function private.refuse_cancelled_event();
create trigger trg_refuse_cancelled_event before insert on league_joker_plays
  for each row execute function private.refuse_cancelled_event();

-- The admin -------------------------------------------------------------------------------------------

-- What a cancellation changes, before it (what it would) and after (what it did): the players who
-- posed a podium, the league jokers given back, the Manager teams with a starter of the event left
-- without a mark (a mark of its heats still counts, M10).
create function public.admin_event_cancellation(p_event uuid)
returns table (players int, jokers int, teams int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads a cancellation' using errcode = '42501';
  end if;
  return query
    select
      (select count(*)::int from predictions p where p.event_id = e.id),
      (select count(*)::int from league_joker_plays j
       where j.event_id = e.id
         and case when e.cancelled_at is null
                  then not private.joker_given_back(j.league_id, j.user_id, j.event_id, j.kind)
                  else j.returned_at is not null end),
      (select count(distinct (l.league_id, l.user_id))::int
       from manager_lineup_entries l
       join entries n on n.event_id = e.id and n.athlete_id = l.athlete_id
       where l.competition_id = e.competition_id and l.role = 'starter'
         and l.discipline = e.discipline
         and not exists (select 1 from event_performances r join events o on o.id = r.event_id
                         where o.competition_id = e.competition_id and o.discipline = e.discipline
                           and r.athlete_id = l.athlete_id and r.status = 'ok'))
    from events e where e.id = p_event;
end $$;
revoke execute on function public.admin_event_cancellation(uuid) from public, anon;
grant execute on function public.admin_event_cancellation(uuid) to authenticated;

create function public.admin_cancel_event(p_slug text, p_reason text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
  v_note text := case when p_reason = 'other' then nullif(btrim(p_note), '') end;
begin
  if not is_admin() then
    raise exception 'only an admin can cancel an event' using errcode = '42501';
  end if;
  select * into v_event from events where slug = p_slug for update;
  if v_event.id is null then
    raise exception 'unknown event' using errcode = 'FT004';
  end if;
  if v_event.cancelled_at is not null then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  if v_event.round <> 'final'
     or p_reason is null or p_reason not in ('weather', 'no_finisher', 'withdrawn', 'other')
     or (p_reason = 'other' and (v_note is null or char_length(v_note) > 80)) then
    raise exception 'a final is cancelled with a reason' using errcode = '22023';
  end if;
  if exists (select 1 from results where event_id = v_event.id)
     or exists (select 1 from event_performances
                where event_id = v_event.id and status <> 'dns') then
    raise exception 'the event has a result' using errcode = 'FT061';
  end if;
  -- The cards already back in a hand (a sabotage that missed) are not given back twice.
  update league_joker_plays j set returned_at = now()
  where j.event_id = v_event.id
    and not private.joker_given_back(j.league_id, j.user_id, j.event_id, j.kind);
  -- Points left by a result taken off since: 0 for everyone.
  delete from score_events where event_id = v_event.id;
  update frenchtrack_picks set points = null, scored_at = null where event_id = v_event.id;
  update events set status = 'finished', cancelled_at = now(), cancel_reason = p_reason,
                    cancel_note = v_note
  where id = v_event.id;
  insert into admin_actions (admin_id, action, event_id, payload, reason)
  select auth.uid(), 'cancel_event', v_event.id, to_jsonb(c), coalesce(v_note, p_reason)
  from admin_event_cancellation(v_event.id) c;
end $$;
revoke execute on function public.admin_cancel_event(text, text, text) from public, anon;
grant execute on function public.admin_cancel_event(text, text, text) to authenticated;

create function public.admin_restore_event(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
begin
  if not is_admin() then
    raise exception 'only an admin can restore an event' using errcode = '42501';
  end if;
  select * into v_event from events where slug = p_slug for update;
  if v_event.id is null then
    raise exception 'unknown event' using errcode = 'FT004';
  end if;
  -- Sent twice, or already restored by another admin.
  if v_event.cancelled_at is null then
    return;
  end if;
  -- A card played again on another event stays there; the others go down again.
  delete from league_joker_plays j
  where j.event_id = v_event.id and j.returned_at is not null
    and exists (select 1 from league_joker_plays o
                where o.league_id = j.league_id and o.user_id = j.user_id and o.kind = j.kind
                  and o.event_id <> j.event_id
                  and not private.joker_given_back(o.league_id, o.user_id, o.event_id, o.kind));
  update league_joker_plays set returned_at = null where event_id = v_event.id;
  -- The lock is not touched: a past one stays past.
  update events set status = 'upcoming', cancelled_at = null, cancel_reason = null, cancel_note = null
  where id = v_event.id;
  perform private.log_admin_action('restore_event', v_event.id, '{}'::jsonb);
end $$;
revoke execute on function public.admin_restore_event(text) from public, anon;
grant execute on function public.admin_restore_event(text) to authenticated;
