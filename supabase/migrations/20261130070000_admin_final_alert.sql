-- #1284: the day before, the admins are told by push of a final that locks within 24 hours with
-- no start list, or no odds when its competition plays with odds, before the players find it.
-- - One alert per event: once sent to the admins' devices, it is in reminder_log (kind
--   'admin_alert', ref = the event id) and never sent again, whatever pg_cron runs next.
-- - Off in pre-production (supabase/preprod/demo.sql turns it off at each load): the demo
--   competitions lack start lists and odds on purpose. The test mode (#977) still shows an example.

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert'));

-- One row: whether the admin alerts are sent on this project (production: yes).
create table private.push_settings (
  id           boolean primary key default true check (id),
  admin_alerts boolean not null default true
);
insert into private.push_settings default values;
revoke all on private.push_settings from public, anon, authenticated;

create function private.admin_alert_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  with finals as (
    select e.id, e.slug, e.discipline, e.gender, e.lock_at, c.name as competition_name,
      not exists (select 1 from entries n where n.event_id = e.id) as no_start_list,
      c.odds_enabled and not exists (select 1 from event_odds o where o.event_id = e.id) as no_odds
    from events e
    join competitions c on c.id = e.competition_id
    where e.round = 'final' and e.status = 'upcoming'
      and e.lock_at > p_now and e.lock_at <= p_now + interval '24 hours'
      and (select admin_alerts from private.push_settings)
      and not exists (select 1 from reminder_log g
                      where g.kind = 'admin_alert' and g.ref = e.id::text)
  )
  select p.id, 'admin_alert'::text, (f.lock_at at time zone 'Europe/Paris')::date, f.id::text,
    jsonb_build_object('competition_name', f.competition_name, 'no_start_list', f.no_start_list,
                       'no_odds', f.no_odds,
                       'event', jsonb_build_object('slug', f.slug, 'discipline', f.discipline,
                                                   'gender', f.gender, 'lock_at', f.lock_at))
  from finals f
  cross join profiles p
  left join reminder_settings r on r.user_id = p.id
  where (f.no_start_list or f.no_odds)
    and p.is_admin and p.blocked_at is null
    and exists (select 1 from push_subscriptions s where s.user_id = p.id)
    and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
$$;
revoke execute on function private.admin_alert_due(timestamptz) from public, anon, authenticated;

-- As in 20261129180000_league_jokers_feed_and_alert.sql, with the admin alert.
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
        select * from private.admin_alert_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
