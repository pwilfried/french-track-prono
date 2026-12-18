-- #1437: « mercato_open » (family « Manager »): once the mercato of a league opens, every member is
-- told once, with the end of the first round and the link to the catalogue.
alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done', 'mercato_open'));

-- The openings due at p_now, one row per member and league: opened less than 24 hours ago, first
-- round still running.
create function private.mercato_open_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  with players as (
    -- Not blocked, with a device, the « Manager » family on, outside their quiet hours.
    select p.id as user_id
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and coalesce(r.manager, true)
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
      and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
  )
  select m.user_id, 'mercato_open'::text, (l.mercato_opened_at at time zone 'Europe/Paris')::date,
    l.id::text,
    jsonb_build_object('league_id', l.id, 'league_name', l.name, 'ends_at', o.ends_at)
  from manager_leagues l
  cross join lateral private.manager_open_round(l.id) o
  join manager_members m on m.league_id = l.id
  join players pl on pl.user_id = m.user_id
  where l.mercato_opened_at > p_now - interval '24 hours' and l.mercato_opened_at <= p_now
    and o.round = 1 and o.ends_at > p_now
    and not exists (select 1 from reminder_log g
                    where g.user_id = m.user_id and g.kind = 'mercato_open'
                      and g.ref = l.id::text)
$$;
revoke execute on function private.mercato_open_due(timestamptz) from public, anon, authenticated;

-- As in 20261206180000_suggestions.sql, with the mercato openings.
create or replace function private.reminder_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.kind, p.evening, ''::text, p.payload, p.devices
  from private.prediction_reminder_due(p_now) p
  union all
  select m.user_id, m.kind, m.evening::text, m.ref, m.payload,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
     from push_subscriptions s where s.user_id = m.user_id)
  from (select * from private.manager_reminder_due(p_now)
        union all
        select * from private.moment_reaction_due(p_now)
        union all
        select * from private.mercato_reveal_due(p_now)
        union all
        select * from private.trash_talk_due(p_now)
        union all
        select * from private.trophy_due(p_now)
        union all
        select * from private.scout_due(p_now)
        union all
        select * from private.sabotaged_due(p_now)
        union all
        select * from private.admin_alert_due(p_now)
        union all
        select * from private.community_due(p_now)
        union all
        select * from private.suggestion_done_due(p_now)
        union all
        select * from private.mercato_open_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
