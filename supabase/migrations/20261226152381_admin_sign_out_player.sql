-- #2381: the admin signs a player out of every device when their account is stolen (mock-up
-- boards/1323, « Compte volé ? »). auth.admin.signOut() wants the player's token, which the admin
-- does not have: their rows of auth.sessions are deleted here, and the refresh tokens with them.
-- An access token issued before stays valid until it expires (jwt_expiry, an hour at most). The
-- app asks the auth server, which refuses it at once, and so does the auth server for an e-mail
-- change; a direct call to the API still reads and plays until then, but the functions that ask
-- private.require_live_session() refuse it: deleting the account, turning notifications on.
-- Error codes: 42501 not an admin, or no live session; P0002 unknown player, or an admin.

-- The caller is signed in, and their session is still open. The session is locked: an action under
-- way ends before the session is closed, so it cannot slip a device in behind the admin.
create function private.require_live_session() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from auth.sessions
  where id = nullif(auth.jwt() ->> 'session_id', '')::uuid and user_id = auth.uid()
  for key share;
  if not found then
    raise exception 'sign in first' using errcode = '42501';
  end if;
end $$;
revoke execute on function private.require_live_session() from public, anon, authenticated;

-- As in 20261109010000_player_moderation.sql, with a live session.
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.require_live_session();
  perform private.delete_account(auth.uid());
end $$;

-- As in 20261115080000_report_and_device_caps.sql, with a live session.
create or replace function save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_live_session();
  insert into push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- Ten devices at most: the oldest ones go.
  delete from push_subscriptions
  where user_id = auth.uid()
    and endpoint not in (select endpoint from push_subscriptions where user_id = auth.uid()
                         order by created_at desc, endpoint limit 10);
end $$;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance',
                    'edit_athlete', 'edit_competition', 'set_odds', 'set_rule',
                    'moderate_league', 'moderate_player', 'create_discipline', 'moderate_club',
                    'set_manager_rules', 'set_performances', 'run_manager_scoring', 'lock_event',
                    'reopen_event', 'set_season_cutover', 'review_suggestion', 'set_joker',
                    'publish_competition', 'set_race_history', 'apply_manager_prices',
                    'set_club_min_players', 'edit_discipline_sheet', 'exclude_from_ranking',
                    'dismiss_podium_flag', 'set_trophy_witness', 'set_pentathlon_answer',
                    'rank_pentathlon', 'set_national_selection', 'cut_joker', 'cancel_joker_cut',
                    'restore_joker', 'admin_sign_in', 'add_admin', 'remove_admin',
                    'search_email', 'export_personal_data', 'delete_discipline',
                    'sign_out_player'));

create function admin_sign_out_player(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_pseudo text;
begin
  if not is_admin() then
    raise exception 'only an admin signs a player out' using errcode = '42501';
  end if;
  select pseudo into v_pseudo from profiles where id = p_user and not is_admin;
  if v_pseudo is null then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  -- The sessions first: see private.require_live_session().
  delete from auth.sessions where user_id = p_user;
  delete from push_subscriptions where user_id = p_user;
  -- Neither the address nor the devices.
  perform private.log_admin_action('sign_out_player', null,
    jsonb_build_object('player', p_user, 'pseudo', v_pseudo));
end $$;
revoke execute on function admin_sign_out_player(uuid) from public, anon;
grant execute on function admin_sign_out_player(uuid) to authenticated;
