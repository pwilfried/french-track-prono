-- #1330: the admin sends a free push notification from the back-office (tab « Push »), to every
-- player, to a league or to the players of a competition, or only to their own devices (a test).
--
-- A free send leaves 10 seconds after the request: until then it can be cancelled (« Annuler
-- l'envoi ») or sent at once. The server waits for send_at, so a cancelled send never leaves.
-- One free send a day (Paris day), checked here; the automatic reminders do not count.
-- Family « FrenchTrack » (reminder_settings.frenchtrack, on by default) is respected. Sent by
-- the same cron as the other notifications: reminder_log (kind admin_push, ref push:<id>) keeps
-- it from being sent twice. No quiet hours here: the admin chose the moment.

create table admin_pushes (
  id           uuid primary key default gen_random_uuid(),
  created_by   uuid not null references profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  title        text not null check (char_length(title) between 1 and 40),
  message      text not null check (char_length(message) between 1 and 120),
  -- A page of the app.
  link         text not null check (char_length(link) <= 200 and link like '/%' and link not like '//%'),
  target       text not null check (target in ('all', 'league', 'competition')),
  target_id    uuid,
  test         boolean not null default false,
  send_at      timestamptz not null,
  cancelled_at timestamptz,
  -- Devices that refused the notification (the others are counted in reminder_log).
  failed       int not null default 0 check (failed >= 0),
  check ((target = 'all') = (target_id is null))
);
create index on admin_pushes (created_at desc);
alter table admin_pushes enable row level security;
revoke all on admin_pushes from anon, authenticated;

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done', 'mercato_open',
                  'admin_push'));

-- The players a target touches: with a device and FrenchTrack on (reached), with a device and
-- FrenchTrack off (muted). Admin only.
create function admin_push_audience(p_target text, p_target_id uuid default null)
returns table (reached int, muted int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the audience' using errcode = '42501';
  end if;
  return query
    select (count(*) filter (where coalesce(r.frenchtrack, true)))::int,
           (count(*) filter (where not coalesce(r.frenchtrack, true)))::int
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
      and case p_target
            when 'all' then true
            when 'league' then exists (select 1 from league_members m
                                       where m.league_id = p_target_id and m.user_id = p.id)
            when 'competition' then exists (select 1 from predictions x
                                            where x.competition_id = p_target_id and x.user_id = p.id)
            else false
          end;
end $$;

-- The leagues and the competitions a send can target. Admin only.
create function admin_push_targets()
returns table (kind text, id uuid, name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the targets' using errcode = '42501';
  end if;
  return query
    (select 'league'::text, l.id, l.name from leagues l order by l.name limit 200)
    union all
    (select 'competition'::text, c.id, c.name from competitions c order by c.starts_on desc limit 100);
end $$;

-- The state of the tab: free sends left today (Paris day) and the latest announcement, to reuse.
create function admin_push_state()
returns table (remaining int, last_title text, last_message text, last_link text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the push state' using errcode = '42501';
  end if;
  return query
    select greatest(1 - (select count(*) from admin_pushes a
                         where not a.test and a.cancelled_at is null
                           and (a.created_at at time zone 'Europe/Paris')::date
                               = (now() at time zone 'Europe/Paris')::date), 0)::int,
           left(n.title, 40), left(coalesce(n.subtitle, ''), 120),
           case when n.link like '/%' and n.link not like '//%' then n.link else '/communaute' end
    from (select 1) one
    left join lateral (select * from announcements order by published_at desc limit 1) n on true;
end $$;

-- Plans a send: leaves in 10 seconds (a test, at once, to the admin's own devices). Returns its id.
create function admin_schedule_push(p_title text, p_message text, p_link text, p_target text,
                                    p_target_id uuid, p_test boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_link text := btrim(coalesce(p_link, ''));
  v_test boolean := coalesce(p_test, false);
begin
  if not is_admin() then
    raise exception 'only an admin sends a notification' using errcode = '42501';
  end if;
  if char_length(v_title) not between 1 and 40 or char_length(v_message) not between 1 and 120
     or v_link not like '/%' or v_link like '//%' or char_length(v_link) > 200
     or p_target not in ('all', 'league', 'competition')
     or (p_target = 'all') <> (p_target_id is null)
     -- No emoji in a notification (#1851).
     or v_title ~ '[\U0001F000-\U0001FAFF\u2600-\u27BF]'
     or v_message ~ '[\U0001F000-\U0001FAFF\u2600-\u27BF]'
     or (p_target = 'league' and not exists (select 1 from leagues where id = p_target_id))
     or (p_target = 'competition' and not exists (select 1 from competitions where id = p_target_id)) then
    raise exception 'invalid notification' using errcode = '22023';
  end if;
  -- Two requests at once cannot both pass the daily limit.
  perform pg_advisory_xact_lock(hashtext('admin_push'));
  if not v_test and exists (
       select 1 from admin_pushes a
       where not a.test and a.cancelled_at is null
         and (a.created_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date) then
    raise exception 'daily limit reached' using errcode = '53400';
  end if;
  insert into admin_pushes (created_by, title, message, link, target, target_id, test, send_at)
  values (auth.uid(), v_title, v_message, v_link, p_target, p_target_id, v_test,
          case when v_test then now() else now() + interval '10 seconds' end)
  returning id into v_id;
  return v_id;
end $$;

-- Cancels a send that has not left yet. False when it is too late (or already cancelled).
create function admin_cancel_push(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_rows int;
begin
  if not is_admin() then
    raise exception 'only an admin cancels a notification' using errcode = '42501';
  end if;
  update admin_pushes set cancelled_at = now()
  where id = p_id and cancelled_at is null and send_at > now();
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

-- Sends at once a send still waiting. False when it already left or was cancelled.
create function admin_send_push_now(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_rows int;
begin
  if not is_admin() then
    raise exception 'only an admin sends a notification' using errcode = '42501';
  end if;
  update admin_pushes set send_at = now()
  where id = p_id and cancelled_at is null and send_at > now();
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

-- The latest sends, with what reached the players. Admin only.
create function admin_pushes_history(p_limit int default 10)
returns table (id uuid, title text, message text, target text, test boolean, send_at timestamptz,
               cancelled boolean, received int, failed int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the sends' using errcode = '42501';
  end if;
  return query
    select a.id, a.title, a.message, a.target, a.test, a.send_at, a.cancelled_at is not null,
           (select count(*) from reminder_log l
            where l.kind = 'admin_push' and l.ref = 'push:' || a.id)::int,
           a.failed
    from admin_pushes a
    order by a.created_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 50);
end $$;

revoke execute on function admin_push_audience(text, uuid) from public, anon;
revoke execute on function admin_push_state() from public, anon;
revoke execute on function admin_push_targets() from public, anon;
grant execute on function admin_push_targets() to authenticated;
revoke execute on function admin_schedule_push(text, text, text, text, uuid, boolean) from public, anon;
revoke execute on function admin_cancel_push(uuid) from public, anon;
revoke execute on function admin_send_push_now(uuid) from public, anon;
revoke execute on function admin_pushes_history(int) from public, anon;
grant execute on function admin_push_audience(text, uuid) to authenticated;
grant execute on function admin_push_state() to authenticated;
grant execute on function admin_schedule_push(text, text, text, text, uuid, boolean) to authenticated;
grant execute on function admin_cancel_push(uuid) to authenticated;
grant execute on function admin_send_push_now(uuid) to authenticated;
grant execute on function admin_pushes_history(int) to authenticated;

-- The sends due, once each per player.
create function private.admin_push_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, 'admin_push'::text, (a.send_at at time zone 'Europe/Paris')::date, 'push:' || a.id,
    jsonb_build_object('title', a.title, 'message', a.message, 'link', a.link)
  from admin_pushes a
  join profiles p on p.blocked_at is null
  left join reminder_settings r on r.user_id = p.id
  where a.cancelled_at is null and a.send_at <= p_now and a.send_at > p_now - interval '1 hour'
    and exists (select 1 from push_subscriptions s where s.user_id = p.id)
    and (case when a.test then p.id = a.created_by
              else coalesce(r.frenchtrack, true)
                   and case a.target
                         when 'all' then true
                         when 'league' then exists (select 1 from league_members m
                                                    where m.league_id = a.target_id and m.user_id = p.id)
                         else exists (select 1 from predictions x
                                      where x.competition_id = a.target_id and x.user_id = p.id)
                       end
         end)
    and not exists (select 1 from reminder_log g
                    where g.user_id = p.id and g.kind = 'admin_push' and g.ref = 'push:' || a.id)
$$;

-- Adds the devices that refused a send: [{"ref": "push:<id>", "failed": n}].
create function private.admin_push_failed(p_failed jsonb) returns void
language sql security definer set search_path = public as $$
  update admin_pushes a set failed = a.failed + f.failed
  from (select s.ref, sum(s.failed)::int as failed
        from jsonb_to_recordset(p_failed) as s(ref text, failed int) group by s.ref) f
  where 'push:' || a.id = f.ref
$$;
revoke execute on function private.admin_push_due(timestamptz) from public, anon, authenticated;
revoke execute on function private.admin_push_failed(jsonb) from public, anon, authenticated;

-- As in 20261218180000_mercato_open_notify.sql, with the free sends of the admin.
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
        select * from private.mercato_open_due(p_now)
        union all
        select * from private.admin_push_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
