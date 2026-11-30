-- #1216: the admin may tell the players about an announcement or a poll (« Prévenir les joueurs »,
-- unticked by default), and reads the results of every poll, closed ones included.
--
-- The notification (family « FrenchTrack », reminder_settings.frenchtrack, on by default) goes
-- once to each player with a device, outside their quiet hours, not blocked, within 24 hours of
-- the publication: title of the announcement (the question of a poll), link to /communaute. Once
-- per announcement or poll and per player (reminder_log.ref = announcement:<id> / poll:<id>), so
-- the cron never repeats it. In preprod the demo players have no device: only the test accounts
-- that subscribed there are told. The texts are in supabase/functions/_shared/push.mjs.

alter table announcements add column notify boolean not null default false;
alter table polls add column notify boolean not null default false;

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community'));

drop function admin_publish_announcement(text, text, text, text);
create function admin_publish_announcement(p_kind text, p_title text, p_subtitle text,
                                           p_link text, p_notify boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'only an admin publishes an announcement' using errcode = '42501';
  end if;
  begin
    insert into announcements (kind, title, subtitle, link, notify)
    values (p_kind, btrim(p_title), nullif(btrim(coalesce(p_subtitle, '')), ''),
            nullif(btrim(coalesce(p_link, '')), ''), coalesce(p_notify, false))
    returning id into v_id;
  exception when check_violation then
    raise exception 'invalid announcement' using errcode = '22023';
  end;
  return v_id;
end $$;
revoke execute on function admin_publish_announcement(text, text, text, text, boolean)
  from public, anon;
grant execute on function admin_publish_announcement(text, text, text, text, boolean)
  to authenticated;

drop function admin_create_poll(text, text[], timestamptz);
create function admin_create_poll(p_question text, p_options text[], p_closes_at timestamptz,
                                  p_notify boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_options text[];
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'only an admin creates a poll' using errcode = '42501';
  end if;
  select coalesce(array_agg(btrim(o) order by n), '{}') into v_options
  from unnest(p_options) with ordinality as t(o, n) where btrim(coalesce(o, '')) <> '';
  if cardinality(v_options) not between 2 and 4
     or exists (select 1 from unnest(v_options) o where length(o) > 40)
     or (select count(distinct lower(o)) from unnest(v_options) o) <> cardinality(v_options)
     or p_closes_at is null or p_closes_at <= now() then
    raise exception 'invalid poll' using errcode = '22023';
  end if;
  begin
    insert into polls (question, options, closes_at, notify)
    values (btrim(p_question), v_options, p_closes_at, coalesce(p_notify, false))
    returning id into v_id;
  exception when check_violation or not_null_violation then
    raise exception 'invalid poll' using errcode = '22023';
  end;
  return v_id;
end $$;
revoke execute on function admin_create_poll(text, text[], timestamptz, boolean) from public, anon;
grant execute on function admin_create_poll(text, text[], timestamptz, boolean) to authenticated;

-- The polls of the back-office, latest first: the open ones, then the p_closed_limit last closed
-- ones, whenever they closed; the votes (one count per answer) are always read. Admin only.
create function admin_polls(p_closed_limit int default 10)
returns table (id uuid, question text, options text[], closes_at timestamptz, votes int[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the polls' using errcode = '42501';
  end if;
  return query
    select p.id, p.question, p.options, p.closes_at,
           (select array_agg((select count(*) from poll_votes c
                              where c.poll_id = p.id and c.choice = n - 1)::int order by n)
            from generate_series(1, cardinality(p.options)) n)
    from polls p
    where p.closes_at > now()
       or p.id in (select c.id from polls c where c.closes_at <= now()
                   order by c.closes_at desc, c.id
                   limit least(greatest(coalesce(p_closed_limit, 10), 0), 50))
    order by p.created_at desc, p.id;
end $$;
revoke execute on function admin_polls(int) from public, anon;
grant execute on function admin_polls(int) to authenticated;

-- The announcements and polls to tell the players about, once each per player.
create function private.community_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  with news as (
    select 'announcement:' || a.id as ref, a.title, a.published_at as at, 'announcement' as what
    from announcements a
    where a.notify
    union all
    select 'poll:' || q.id, q.question, q.created_at, 'poll'
    from polls q
    where q.notify and q.closes_at > p_now
  )
  select p.id, 'community'::text, (n.at at time zone 'Europe/Paris')::date, n.ref,
    jsonb_build_object('what', n.what, 'title', n.title, 'link', '/communaute')
  from news n
  cross join profiles p
  left join reminder_settings r on r.user_id = p.id
  where n.at > p_now - interval '24 hours' and n.at <= p_now
    and p.blocked_at is null
    and coalesce(r.frenchtrack, true)
    and exists (select 1 from push_subscriptions s where s.user_id = p.id)
    and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
    and not exists (select 1 from reminder_log g
                    where g.user_id = p.id and g.kind = 'community' and g.ref = n.ref)
$$;
revoke execute on function private.community_due(timestamptz) from public, anon, authenticated;

-- As in 20261129180000_league_jokers_feed_and_alert.sql, with the admin alert (20261130070000_admin_final_alert.sql) and the community news.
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
        select * from private.community_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
