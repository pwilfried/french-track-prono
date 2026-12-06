-- #1349 (v0.39): « 💡 Une idée pour l'app ? ». A signed-in player sends an idea, a bug or anything
-- else to the team; the admins read them all in « 📬 Boîte à idées », give each a status and, if they
-- wish, a short reply the player reads. Same rules as src/domain/suggestion.ts:
-- - the text goes to the admins only, never to another player (non-goal 6: no free messaging);
-- - a player reads their own suggestions only, the admins read them all;
-- - written only through send_suggestion and admin_set_suggestion_status (no insert, update or
--   delete through the API); the dates are the database's own;
-- - 5 suggestions a day (Paris day) per player, text of 10 to 1 000 characters, page up to 200,
--   reply up to 280;
-- - a status change is kept in the admin log (« Historique »); the first move to « done » tells the
--   author once (family « FrenchTrack »);
-- - the rows go with the account (on delete cascade from auth.users, see delete_my_account).
-- Error codes: 42501 not signed in or not an admin, 22023 invalid suggestion, status or reply,
-- FT065 daily limit reached, FT066 unknown suggestion.

create table suggestions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('idea', 'bug', 'other')),
  body       text not null check (char_length(body) between 10 and 1000),
  page       text check (page is null or char_length(page) <= 200),
  status     text not null default 'received'
             check (status in ('received', 'studying', 'planned', 'done', 'declined')),
  reply      text check (reply is null or char_length(reply) <= 280),
  created_at timestamptz not null default now(),
  -- The first time the suggestion was marked done: the author is told once, from this date.
  done_at    timestamptz
);
create index on suggestions (user_id, created_at desc);
create index on suggestions (status, created_at desc);

alter table suggestions enable row level security;
create policy own_or_admin_read on suggestions for select to authenticated
  using (user_id = auth.uid() or is_admin());
revoke insert, update, delete, truncate on suggestions from anon, authenticated;
grant select on suggestions to authenticated;

-- The signed-in player sends a suggestion. Trimmed; an empty page is none. Five a Paris day at
-- most: the sixth is refused (FT065), counted under a lock so two sends at once cannot pass both.
create function send_suggestion(p_kind text, p_body text, p_page text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_page text := nullif(btrim(coalesce(p_page, '')), '');
  v_id uuid;
begin
  if v_me is null or not exists (select 1 from profiles where id = v_me) then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('idea', 'bug', 'other')
     or char_length(v_body) not between 10 and 1000
     or char_length(coalesce(v_page, '')) > 200 then
    raise exception 'invalid suggestion' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('suggestions:' || v_me::text));
  if (select count(*) from suggestions
      where user_id = v_me
        and (created_at at time zone 'Europe/Paris')::date
            = (now() at time zone 'Europe/Paris')::date) >= 5 then
    raise exception 'five suggestions a day' using errcode = 'FT065';
  end if;
  insert into suggestions (user_id, kind, body, page)
  values (v_me, p_kind, v_body, v_page)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function send_suggestion(text, text, text) from public, anon;
grant execute on function send_suggestion(text, text, text) to authenticated;

-- « 📬 Boîte à idées »: every suggestion, newest first, with the author's pseudo (null once the
-- profile is gone). Admins only.
create function admin_suggestions()
returns table (id uuid, pseudo text, kind text, body text, page text, status text, reply text,
               created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the suggestions' using errcode = '42501';
  end if;
  return query
    select s.id, p.pseudo, s.kind, s.body, s.page, s.status, s.reply, s.created_at
    from suggestions s
    left join profiles p on p.id = s.user_id
    order by s.created_at desc, s.id
    limit 500;
end $$;
revoke execute on function admin_suggestions() from public, anon;
grant execute on function admin_suggestions() to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion'));

-- An admin gives a suggestion its status and, if they wish, a reply (an empty one removes it).
-- The admin log keeps the status before and after.
create function admin_set_suggestion_status(p_id uuid, p_status text, p_reply text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
  v_before text;
begin
  if not is_admin() then
    raise exception 'only an admin reviews a suggestion' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('received', 'studying', 'planned', 'done', 'declined')
     or char_length(coalesce(v_reply, '')) > 280 then
    raise exception 'invalid status or reply' using errcode = '22023';
  end if;
  select status into v_before from suggestions where id = p_id for update;
  if not found then
    raise exception 'unknown suggestion' using errcode = 'FT066';
  end if;
  update suggestions
  set status = p_status,
      reply = v_reply,
      done_at = case when p_status = 'done' then coalesce(done_at, now()) else done_at end
  where id = p_id;
  perform private.log_admin_action('review_suggestion', null,
    jsonb_build_object('suggestion', p_id, 'from', v_before, 'to', p_status,
                       'reply', v_reply is not null));
end $$;
revoke execute on function admin_set_suggestion_status(uuid, text, text) from public, anon;
grant execute on function admin_set_suggestion_status(uuid, text, text) to authenticated;

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done'));

-- The author of a suggestion marked done is told once (family « FrenchTrack », on by default),
-- within 24 hours of the first move to done, outside their quiet hours, if not blocked.
create function private.suggestion_done_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select s.user_id, 'suggestion_done'::text, (s.done_at at time zone 'Europe/Paris')::date,
    'suggestion:' || s.id,
    jsonb_build_object('what', s.kind, 'excerpt', left(s.body, 60), 'link', '/profil/suggestions')
  from suggestions s
  join profiles p on p.id = s.user_id
  left join reminder_settings r on r.user_id = s.user_id
  where s.status = 'done'
    and s.done_at > p_now - interval '24 hours' and s.done_at <= p_now
    and p.blocked_at is null
    and coalesce(r.frenchtrack, true)
    and exists (select 1 from push_subscriptions d where d.user_id = s.user_id)
    and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
    and not exists (select 1 from reminder_log g
                    where g.user_id = s.user_id and g.kind = 'suggestion_done'
                      and g.ref = 'suggestion:' || s.id)
$$;
revoke execute on function private.suggestion_done_due(timestamptz) from public, anon, authenticated;

-- As in 20261130110000_community_notify.sql, with the suggestions marked done.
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
        select * from private.suggestion_done_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
