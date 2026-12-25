-- #2378: « Couper partout », the emergency stop of a joker (a bug in its points, or too strong), in
-- the prediction leagues and in the Manager.
-- - The admin gives a reason; the stop waits 10 seconds in the database (as a free push,
--   20261221210000_admin_push.sql): until then it can be cancelled. Past them, the page of the admin
--   asks for it (admin_finish_joker_cut), or the cron job « joker-cuts » within the minute when the
--   page was closed.
-- - The joker is turned off in the catalogue. The rows of league_jokers and manager_league_jokers
--   stay: their foreign key would take the cards played on locked events, so points, with them.
-- - The cards on events (matchdays) not locked yet go back to the players; a card on a locked one
--   keeps its effect.
-- - The players are told by an announcement, taken away once the joker is back.
-- - Back, the joker is again in the leagues that had it, and nowhere else. It is not a new one:
--   jokers.activated_at does not move, so no « Nouveau » and nobody to tell.
-- - Each action is a line of the history, with the reason. A joker stopped comes back through
--   admin_restore_joker() only.
-- A joker turned off leaves the hand of the prediction leagues, as it did in the Manager (#2212),
-- and the jokers shown before joining.
-- Error codes: 42501 not an admin, P0002 unknown joker or nothing to put back, 22023 invalid reason
-- or announcement, FT127 the joker is off or already being stopped, FT070 (set_joker_active) the
-- joker is stopped everywhere.

create table joker_cuts (
  id              uuid primary key default gen_random_uuid(),
  game            text not null,
  kind            text not null,
  reason          text not null check (reason in ('bug', 'too_strong', 'other')),
  -- What the players read, published with the stop. Same bounds as announcements.
  title           text not null check (char_length(title) between 1 and 60),
  subtitle        text not null check (char_length(subtitle) between 1 and 120),
  created_by      uuid references profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  cut_at          timestamptz not null default now() + interval '10 seconds',
  cancelled_at    timestamptz,
  done_at         timestamptz,
  restored_at     timestamptz,
  -- The cards given back.
  cards           int not null default 0 check (cards >= 0),
  announcement_id uuid references announcements(id) on delete set null,
  foreign key (game, kind) references jokers(game, kind),
  check (cancelled_at is null or done_at is null),
  check (restored_at is null or done_at is not null)
);
-- One stop at a time for a joker, waiting or in force.
create unique index joker_cuts_open on joker_cuts (game, kind)
  where cancelled_at is null and restored_at is null;
alter table joker_cuts enable row level security;
revoke all on joker_cuts from anon, authenticated;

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
                    'search_email', 'export_personal_data'));

alter table announcements drop constraint announcements_kind_check;
alter table announcements add constraint announcements_kind_check
  check (kind in ('episode', 'competition_open', 'schedule', 'scale', 'joker'));

-- True while a joker is stopped everywhere.
create function private.joker_is_cut(p_game text, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from joker_cuts where game = p_game and kind = p_kind
                                            and done_at is not null and restored_at is null)
$$;
revoke execute on function private.joker_is_cut(text, text) from public, anon, authenticated;

-- As in 20261224010000_new_league_jokers.sql, but a joker put back after a stop is not a new one.
create or replace function private.stamp_joker_activation() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active)
     and not private.joker_is_cut(new.game, new.kind) then
    new.activated_at := now();
  end if;
  return new;
end $$;

-- As in 20261206230000_immutable_admin_log.sql, but never past a stop (nor by the undo of an older
-- line of the history): its announcement and its line would stay.
create or replace function set_joker_active(p_game text, p_kind text, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before boolean;
begin
  if not is_admin() then
    raise exception 'only an admin sets the jokers' using errcode = '42501';
  end if;
  select active into v_before from jokers where game = p_game and kind = p_kind for update;
  if not found then
    raise exception 'unknown joker' using errcode = 'P0002';
  end if;
  if p_active and private.joker_is_cut(p_game, p_kind) then
    raise exception 'this joker is stopped everywhere' using errcode = 'FT070';
  end if;
  update jokers set active = p_active where game = p_game and kind = p_kind;
  perform private.log_admin_change('set_joker', null,
    jsonb_build_object('game', p_game, 'kind', p_kind),
    jsonb_build_object(p_kind, v_before), jsonb_build_object(p_kind, p_active), true);
end $$;

-- ---------------------------------------------------------------------------------------------
-- A card put down while the joker is being stopped: the lock on its row of the catalogue makes one
-- wait for the other, so no card slips in. The player never waits (skip locked: a row being changed
-- counts as off), so the two never block each other.

create or replace function private.refuse_inactive_joker() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from jokers where game = 'predictions' and kind = new.kind and active
  for share skip locked;
  if not found then
    raise exception 'this joker is turned off' using errcode = 'FT045';
  end if;
  return new;
end $$;
revoke execute on function private.refuse_inactive_joker() from public, anon, authenticated;
create or replace function private.refuse_inactive_manager_joker() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from jokers where game = 'manager' and kind = new.kind and active
  for share skip locked;
  if not found then
    raise exception 'this joker is turned off' using errcode = 'FT045';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------------------------
-- The stop.

-- Asks for the stop of a joker, in 10 seconds. Returns its id.
create function admin_cut_joker(p_game text, p_kind text, p_reason text, p_title text,
                                p_subtitle text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_active boolean;
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'only an admin stops a joker' using errcode = '42501';
  end if;
  select active into v_active from jokers where game = p_game and kind = p_kind;
  if not found then
    raise exception 'unknown joker' using errcode = 'P0002';
  end if;
  if not v_active then
    raise exception 'this joker is already off' using errcode = 'FT127';
  end if;
  insert into joker_cuts (game, kind, reason, title, subtitle, created_by)
  values (p_game, p_kind, p_reason, btrim(p_title), btrim(p_subtitle), auth.uid())
  returning id into v_id;
  return v_id;
exception
  when unique_violation then
    raise exception 'this joker is already being stopped' using errcode = 'FT127';
  when check_violation or not_null_violation then
    raise exception 'invalid reason or announcement' using errcode = '22023';
end $$;
revoke execute on function admin_cut_joker(text, text, text, text, text) from public, anon;
grant execute on function admin_cut_joker(text, text, text, text, text) to authenticated;

-- Cancels a stop within its 10 seconds. False when it is too late (or already cancelled).
create function admin_cancel_joker_cut(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v joker_cuts;
begin
  if not is_admin() then
    raise exception 'only an admin cancels the stop of a joker' using errcode = '42501';
  end if;
  update joker_cuts set cancelled_at = now()
  where id = p_id and cancelled_at is null and done_at is null and cut_at > now()
  returning * into v;
  if not found then
    return false;
  end if;
  -- Before and after are the same: the joker never left.
  perform private.log_admin_change('cancel_joker_cut', null,
    jsonb_build_object('game', v.game, 'kind', v.kind),
    jsonb_build_object(v.kind, true), jsonb_build_object(v.kind, true), false, v.reason);
  return true;
end $$;
revoke execute on function admin_cancel_joker_cut(uuid) from public, anon;
grant execute on function admin_cancel_joker_cut(uuid) to authenticated;

-- The cards of a joker on events (matchdays) not locked yet: the ones a stop gives back. A
-- « Transfert express » is over once signed: never one of them.
create function private.open_joker_cards(p_game text, p_kind text)
returns table (league_id uuid, user_id uuid, place_id uuid)
language sql stable security definer set search_path = public as $$
  select p.league_id, p.user_id, p.event_id
  from league_joker_plays p join events e on e.id = p.event_id and e.lock_at > now()
  where p_game = 'predictions' and p.kind = p_kind
  union all
  select p.league_id, p.user_id, p.competition_id
  from manager_joker_plays p
  join (select c.competition_id from (select distinct competition_id from manager_joker_plays
                                      where p_game = 'manager' and kind = p_kind) c
        where not coalesce(private.manager_locked(c.competition_id), false)) o
    on o.competition_id = p.competition_id
  where p_game = 'manager' and p.kind = p_kind
$$;
revoke execute on function private.open_joker_cards(text, text) from public, anon, authenticated;

-- Applies the stops whose 10 seconds are over (only p_id when given); how many.
create function private.apply_joker_cuts(p_id uuid default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v joker_cuts;
  v_cards int;
  v_announcement uuid;
  v_done bigint := 0;
begin
  for v in select * from joker_cuts
           where cancelled_at is null and done_at is null and cut_at <= now()
             and (p_id is null or id = p_id)
           order by id for update
  loop
    -- First the catalogue: no new card from here on, then the cards already down.
    update jokers set active = false where game = v.game and kind = v.kind;
    if v.game = 'predictions' then
      delete from league_joker_plays p using private.open_joker_cards(v.game, v.kind) o
      where p.league_id = o.league_id and p.user_id = o.user_id and p.kind = v.kind;
    else
      delete from manager_joker_plays p using private.open_joker_cards(v.game, v.kind) o
      where p.league_id = o.league_id and p.user_id = o.user_id and p.kind = v.kind;
    end if;
    get diagnostics v_cards = row_count;
    insert into announcements (kind, title, subtitle, link, notify)
    values ('joker', v.title, v.subtitle,
            case v.game when 'manager' then '/regles/manager' else '/regles' end, true)
    returning id into v_announcement;
    update joker_cuts set done_at = now(), cards = v_cards, announcement_id = v_announcement
    where id = v.id;
    -- In the name of the admin who asked: the cron job has no session.
    insert into admin_actions (admin_id, action, payload, before, after, reason)
    values (v.created_by, 'cut_joker',
            jsonb_build_object('game', v.game, 'kind', v.kind, 'cards', v_cards),
            jsonb_build_object(v.kind, true), jsonb_build_object(v.kind, false), v.reason);
    v_done := v_done + 1;
  end loop;
  return v_done;
end $$;
revoke execute on function private.apply_joker_cuts(uuid) from public, anon, authenticated;

-- Applies a stop at the end of its 10 seconds, without waiting for the cron job. True once it is in
-- force; false when it is too early or cancelled.
create function admin_finish_joker_cut(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin stops a joker' using errcode = '42501';
  end if;
  perform private.apply_joker_cuts(p_id);
  return exists (select 1 from joker_cuts where id = p_id and done_at is not null);
end $$;
revoke execute on function admin_finish_joker_cut(uuid) from public, anon;
grant execute on function admin_finish_joker_cut(uuid) to authenticated;

-- « Le remettre dans toutes les ligues »: the joker is back in the leagues that had it.
create function admin_restore_joker(p_game text, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v joker_cuts;
begin
  if not is_admin() then
    raise exception 'only an admin puts a joker back' using errcode = '42501';
  end if;
  select * into v from joker_cuts
  where game = p_game and kind = p_kind and done_at is not null and restored_at is null
  for update;
  if not found then
    raise exception 'this joker is not stopped' using errcode = 'P0002';
  end if;
  -- While the stop is still in force: the trigger then leaves activated_at alone.
  update jokers set active = true where game = p_game and kind = p_kind;
  update joker_cuts set restored_at = now() where id = v.id;
  -- What it says is no longer true.
  delete from announcements where id = v.announcement_id;
  perform private.log_admin_change('restore_joker', null,
    jsonb_build_object('game', p_game, 'kind', p_kind),
    jsonb_build_object(p_kind, false), jsonb_build_object(p_kind, true), false, v.reason);
end $$;
revoke execute on function admin_restore_joker(text, text) from public, anon;
grant execute on function admin_restore_joker(text, text) to authenticated;

-- The stops waiting or in force. seconds: what is left to cancel, by the clock of the database.
-- cards: the ones given back, or to give back while it waits.
create function admin_joker_cuts()
returns table (id uuid, game text, kind text, reason text, seconds int, done boolean, cards int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin reads the stops' using errcode = '42501';
  end if;
  return query
  select c.id, c.game, c.kind, c.reason,
         case when c.done_at is null
              then greatest(ceil(extract(epoch from c.cut_at - now())), 0)::int else 0 end,
         c.done_at is not null,
         case when c.done_at is null
              then (select count(*)::int from private.open_joker_cards(c.game, c.kind))
              else c.cards end
  from joker_cuts c
  where c.cancelled_at is null and c.restored_at is null
  order by c.created_at;
end $$;
revoke execute on function admin_joker_cuts() from public, anon;
grant execute on function admin_joker_cuts() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A joker turned off is no longer shown: in the hand of a prediction league, before joining a
-- league, nor « Transfert express » on the team page (once signed, it stays there).

drop policy members_read on league_jokers;
create policy members_read on league_jokers for select to authenticated
  using ((select is_admin())
         or (is_league_member(league_id)
             and exists (select 1 from jokers j
                         where j.game = 'predictions' and j.kind = league_jokers.kind
                           and j.active)));

-- As in 20261223230000_league_joker_choice.sql, without the jokers turned off.
create or replace function league_invite_jokers(p_code text)
returns text[]
language plpgsql security definer set search_path = public as $$
declare v_league uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (select count(*) from league_join_failures
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes, try again later' using errcode = 'FT012';
  end if;
  select id into v_league from leagues
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if v_league is null then
    insert into league_join_failures (user_id) values (auth.uid());
    return null;
  end if;
  return coalesce((select array_agg(lj.kind order by j.position)
                   from league_jokers lj
                   join jokers j on j.game = 'predictions' and j.kind = lj.kind and j.active
                   where lj.league_id = v_league), '{}');
end $$;

-- As in 20261224100000_manager_league_joker_choice.sql, without the jokers turned off.
create or replace function manager_invite_status(p_code text)
returns table(status text, player_target integer, competition_count integer, season_legs integer, jokers text[])
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (select count(*) from league_join_failures
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes, try again later' using errcode = 'FT012';
  end if;
  select * into v_league from manager_leagues
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if v_league.id is null then
    insert into league_join_failures (user_id) values (auth.uid());
    return;
  end if;
  status := case
    when is_manager_member(v_league.id) then 'open'
    when v_league.mercato_opened_at is not null then 'mercato_open'
    when (select count(*) from manager_members where league_id = v_league.id)
         >= v_league.player_target then 'full'
    else 'open' end;
  player_target := v_league.player_target;
  competition_count := private.manager_counted_competitions(v_league.id,
    greatest(coalesce(v_league.mercato_starts_at, now()), now()));
  season_legs := private.manager_planned_legs(v_league.id);
  jokers := coalesce((select array_agg(mj.kind order by j.position)
                      from manager_league_jokers mj
                      join jokers j on j.game = 'manager' and j.kind = mj.kind and j.active
                      where mj.league_id = v_league.id), '{}');
  return next;
end $$;

-- As in 20261129170000_manager_scout_express_transfer.sql, without the card once turned off, unless it is
-- signed already.
create or replace function manager_express_transfer_state(p_league uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_done manager_express_transfers%rowtype;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  select * into v_done from manager_express_transfers
  where league_id = p_league and user_id = v_uid;
  return jsonb_build_object(
    'in_league', exists (select 1 from manager_league_jokers mj
                         join jokers j on j.game = 'manager' and j.kind = mj.kind
                         where mj.league_id = p_league and mj.kind = 'express_transfer'
                           and (j.active or v_done.user_id is not null)),
    'used', v_done.user_id is not null,
    'out_id', v_done.out_id, 'in_id', v_done.in_id,
    'open', exists (select 1 from manager_leagues
                    where id = p_league and mercato_closed_at is not null)
            and not private.manager_duel_running(p_league));
end $$;

-- ---------------------------------------------------------------------------------------------
-- The cron job, for a page closed before the end of the 10 seconds. As in
-- 20261207050000_job_runs.sql, with « joker-cuts ».
create or replace function private.cron_run(p_job text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_started timestamptz := clock_timestamp();
  v_done bigint := 0;
begin
  if p_job is null or p_job not in ('push-notifications', 'manager-rounds',
                                    'manager-lineup-carry-over', 'cron-history-purge',
                                    'league-seasons', 'joker-cuts') then
    raise exception 'unknown cron job %', p_job using errcode = '20000';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('cron:' || p_job)) then
    return 'busy';
  end if;
  begin
    case p_job
      -- The sends are written by the Edge Function itself (pg_net calls it afterwards).
      when 'push-notifications' then perform private.push_notifications_call();
      when 'manager-rounds' then v_done := private.close_manager_rounds();
      when 'manager-lineup-carry-over' then v_done := private.manager_carry_over_lineups();
      -- What the purge deletes is not worth a row every 10 minutes.
      when 'cron-history-purge' then
        perform private.purge_cron_history();
        perform private.purge_job_runs();
      when 'league-seasons' then perform private.freeze_league_seasons();
      when 'joker-cuts' then v_done := private.apply_joker_cuts();
    end case;
  exception when others then
    insert into job_runs (job, started_at, finished_at, result, summary)
    values (p_job, v_started, clock_timestamp(), 'failed', 'SQLSTATE ' || sqlstate);
    return 'failed';
  end;
  if v_done > 0 or not exists (select 1 from job_runs
                               where job = p_job and started_at > now() - interval '1 hour') then
    insert into job_runs (job, started_at, finished_at, result, done)
    values (p_job, v_started, clock_timestamp(), 'ok', least(v_done, 2147483647)::int);
  end if;
  return 'done';
end $$;

select cron.schedule('joker-cuts', '* * * * *', $$select private.cron_run('joker-cuts')$$);
