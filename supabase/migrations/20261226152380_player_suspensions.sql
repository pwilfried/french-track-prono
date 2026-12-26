-- #2380: the admin warns a player, or suspends them for 7 days, 30 days or for good, with a reason.
-- It takes over the block of #343 (for good, no reason, and only the predictions and the leagues
-- refused it). Rules (mock-ups boards/1323 and boards/2380):
-- - a suspension has a start, an end (null: for good) and a reason of 1 to 200 characters. The end
--   is compared with now() at each check: no task lifts it;
-- - while it runs, the database refuses every way to play or to write to the others (FT014), by one
--   check, private.is_suspended: predictions, jokers, leagues created or joined, Manager bids,
--   lineups and invitations, Manager express, pentathlon, national team, reactions, ideas,
--   reports. What was saved before stays and counts;
-- - what stays open: reading, signing out, one's profile and settings, leaving a league, running a
--   league one created (the others wait for its mercato), deleting one's account;
-- - 7 or 30 days: the player keeps their points and places. For good: profiles.blocked_at is set,
--   and they leave the rankings of the season of the suspension and of the later ones; the
--   rankings of the seasons finished before keep them;
-- - the reason is read by the player and the admin only (row level security), never from profiles;
--   nobody else can ask who is suspended;
-- - each action is a reversible line of the Historique (admin_undo_action). Undoing a warning or a
--   suspension deletes it: it never happened, the line and its undoing keep the trace.
-- Error codes: 42501 not an admin, P0002 unknown player (or an admin: never suspended), 22023
-- invalid reason or length, FT130 already suspended, FT131 not suspended; FT014 the player is
-- suspended; and those of admin_undo_action (FT068 to FT070).

create table player_sanctions (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references profiles(id) on delete cascade,
  kind      text not null check (kind in ('warning', 'suspension')),
  reason    text not null check (char_length(reason) between 1 and 200 and reason = btrim(reason)),
  starts_at timestamptz not null default now(),
  -- Null: a suspension for good, or a warning.
  ends_at   timestamptz check (ends_at > starts_at),
  -- Lifted by the admin before its end.
  lifted_at timestamptz,
  -- The player closed the message: the warning, or the end of the suspension.
  read_at   timestamptz,
  check (kind = 'suspension' or (ends_at is null and lifted_at is null))
);
create index player_sanctions_user on player_sanctions (user_id, starts_at desc);
alter table player_sanctions enable row level security;
create policy own_or_admin_read on player_sanctions for select to authenticated
  using (user_id = (select auth.uid()) or (select is_admin()));
revoke all on player_sanctions from anon, authenticated;
grant select on player_sanctions to authenticated;

-- The accounts blocked before are suspended for good.
insert into player_sanctions (user_id, kind, reason, starts_at)
select id, 'suspension', 'Compte bloqué par l''équipe', blocked_at
from profiles where blocked_at is not null;

-- The checks ---------------------------------------------------------------------

-- The suspension that runs now, if any (one at a time: admin_suspend_player).
create function private.running_suspension(p_user uuid) returns player_sanctions
language sql stable security definer set search_path = public as $$
  select s from player_sanctions s
  where s.user_id = p_user and s.kind = 'suspension' and s.lifted_at is null
    and (s.ends_at is null or s.ends_at > now())
  order by s.starts_at desc limit 1
$$;
revoke execute on function private.running_suspension(uuid) from public, anon, authenticated;

-- May this player play and write? private.is_blocked stays the question of the rankings: a player
-- suspended for good. A block set straight in SQL, without a sanction, refuses too.
create function private.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (private.running_suspension(p_user)).id is not null or private.is_blocked(p_user)
$$;
revoke execute on function private.is_suspended(uuid) from public, anon, authenticated;

-- A suspended player writes none of their own rows in the tables that carry this trigger; the
-- argument names the column of the player (user_id by default). The rows an admin, a task or
-- another player writes for them pass (points, end of a mercato round), and so do the rows deleted
-- in cascade (depth over 1): a suspended player can delete their account.
create function private.refuse_suspended_player() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if auth.uid() is not null
     and not (tg_op = 'DELETE' and pg_trigger_depth() > 1)
     and (v_row ->> coalesce(tg_argv[0], 'user_id')) = auth.uid()::text
     and private.is_suspended(auth.uid()) then
    raise exception 'account suspended' using errcode = 'FT014';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function private.refuse_suspended_player() from public, anon, authenticated;

drop trigger predictions_refuse_blocked on predictions;
drop trigger league_members_refuse_blocked on league_memberships;
drop function refuse_blocked_player();

-- Predictions, the leagues they count in, and jokers.
create trigger refuse_suspended before insert or update or delete on predictions
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert or update or delete on league_predictions
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert or update or delete on league_joker_plays
for each row execute function private.refuse_suspended_player();
-- Leagues created or joined, and rejoined; leaving one stays open.
create trigger refuse_suspended before insert on league_memberships
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended_return before update on league_memberships
for each row when (old.left_at is not null and new.left_at is null)
execute function private.refuse_suspended_player();
-- Manager: leagues, a team taken over, bids, the end of a round, lineups, jokers, invitations.
create trigger refuse_suspended before insert or update of user_id, mercato_done_at
on manager_members for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert or update or delete on manager_bids
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert or update or delete on manager_drafts
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on manager_round_done
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert or update on manager_lineups
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert or update or delete on manager_joker_plays
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on manager_express_transfers
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on manager_replacements
for each row execute function private.refuse_suspended_player('invited_by');
-- Reactions, ideas and reports; taking a reaction back stays open.
create trigger refuse_suspended before insert or update on reactions
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on moment_reactions
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on suggestions
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on league_reports
for each row execute function private.refuse_suspended_player();
create trigger refuse_suspended before insert on moment_reaction_reports
for each row execute function private.refuse_suspended_player();

-- The rankings: the player suspended for good leaves those of the season of the suspension and of
-- the later ones; the seasons finished before keep them.
create function private.hidden_from_ranking(p_user uuid, p_competition uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = p_user and p.blocked_at is not null
      and coalesce((select season_of(c.ends_on) from competitions c where c.id = p_competition)
                   >= season_of((p.blocked_at at time zone 'Europe/Paris')::date), true))
$$;
revoke execute on function private.hidden_from_ranking(uuid, uuid) from public, anon;
-- The policy of score_events below calls it as the player (no right on the schema itself).
grant execute on function private.hidden_from_ranking(uuid, uuid) to authenticated;

drop policy read_all on score_events;
create policy read_all on score_events for select to authenticated
  using (user_id = (select auth.uid()) or (select is_admin())
         or not private.hidden_from_ranking(user_id, competition_id));

-- The functions that asked is_blocked, or read blocked_at, for one of the two questions above.
-- Rewritten from their current definition, one passage each, so nothing else changes; a passage
-- not found (or found twice) stops the migration.
do $$
declare
  v record;
  v_def text;
begin
  for v in
    select * from (values
      -- Playing: one check.
      ('answer_pentathlon(uuid,text)', 'if private.is_blocked(v_user) then',
       'if private.is_suspended(v_user) then'),
      ('set_national_team_pick(text,uuid,boolean)', 'if private.is_blocked(v_user) then',
       'if private.is_suspended(v_user) then'),
      ('save_express_team(uuid,jsonb)', 'if v_user is null or private.is_blocked(v_user) then
    raise exception ''sign in to build a team'' using errcode = ''42501'';
  end if;', 'if v_user is null then
    raise exception ''sign in to build a team'' using errcode = ''42501'';
  end if;
  if private.is_suspended(v_user) then
    raise exception ''account suspended'' using errcode = ''FT014'';
  end if;'),
      -- The triggers of league_memberships and manager_members refuse these two.
      ('enter_league(uuid)', '    if private.is_blocked(auth.uid()) then
      raise exception ''account blocked'' using errcode = ''FT014'';
    end if;
', ''),
      ('answer_manager_replacement(uuid,boolean)', '  if private.is_blocked(auth.uid()) then
    raise exception ''no such player'' using errcode = ''FT081'';
  end if;
', ''),
      ('admin_add_admin(text)', 'if v.blocked_at is not null then',
       'if private.is_suspended(v.id) then'),
      -- The rankings of a season.
      ('private.ranking_totals(text[],text)', '(p.blocked_at is null or p.id',
       '(p.blocked_at is null or not private.hidden_from_ranking(p.id, co.id) or p.id'),
      ('my_season(text[])', '(p.blocked_at is null or p.id',
       '(p.blocked_at is null or not private.hidden_from_ranking(p.id, s.competition_id)
           or p.id'),
      ('private.game_totals(uuid[],date,text)', 'and p.blocked_at is null',
       'and (p.blocked_at is null or not private.hidden_from_ranking(p.id, s.competition_id))'),
      ('private.national_team_totals(uuid)', 'and u.blocked_at is null',
       'and not private.hidden_from_ranking(u.id, p_competition)'),
      ('private.pentathlon_totals(uuid)', 'and p.blocked_at is null',
       'and not private.hidden_from_ranking(p.id, p_competition)'),
      ('express_ranking(uuid,boolean)', 'not private.is_blocked(t.user_id)',
       'not private.hidden_from_ranking(t.user_id,
           (select e.competition_id from express_evenings e where e.id = p_evening))'),
      ('frenchtrack_season(integer)', 'not private.is_blocked(s.user_id)',
       'not private.hidden_from_ranking(s.user_id, c.id)')
    ) as t(fn, was, becomes)
  loop
    v_def := pg_get_functiondef(v.fn::regprocedure);
    if (length(v_def) - length(replace(v_def, v.was, ''))) / length(v.was) <> 1 then
      raise exception 'passage not found once in %', v.fn;
    end if;
    execute replace(v_def, v.was, v.becomes);
  end loop;
end $$;

-- What the admin does -----------------------------------------------------------

-- profiles.blocked_at follows the suspension for good that runs, if any.
create function private.follow_suspension(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update profiles p set blocked_at = r.since
  from (select s.starts_at as since
        from (select 1) one
        left join private.running_suspension(p_user) s on s.ends_at is null) r
  where p.id = p_user and p.blocked_at is distinct from r.since
$$;
revoke execute on function private.follow_suspension(uuid) from public, anon, authenticated;

-- The player a sanction is for, locked: two taps, or two admins, wait for each other.
create function private.sanctioned_player(p_user uuid, p_reason text) returns profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  if not is_admin() then
    raise exception 'only an admin sanctions a player' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 200 then
    raise exception 'a reason of 1 to 200 characters' using errcode = '22023';
  end if;
  select * into v from profiles where id = p_user and not is_admin for update;
  if not found then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  return v;
end $$;
revoke execute on function private.sanctioned_player(uuid, text) from public, anon, authenticated;

-- One reversible line of the Historique; its id, for « Annuler ».
create function private.log_sanction(p_action text, p_player profiles, p_sanction uuid,
                                     p_before jsonb, p_after jsonb, p_reason text) returns uuid
language sql security definer set search_path = public as $$
  insert into admin_actions (admin_id, action, payload, before, after, reversible, reason)
  values (auth.uid(), 'moderate_player',
          jsonb_build_object('player', p_player.id, 'pseudo', p_player.pseudo,
                             'action', p_action, 'sanction', p_sanction),
          p_before, p_after, true, p_reason)
  returning id
$$;
revoke execute on function private.log_sanction(text, profiles, uuid, jsonb, jsonb, text)
  from public, anon, authenticated;

create function admin_warn_player(p_user uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v profiles := private.sanctioned_player(p_user, p_reason);
  v_before int;
  v_id uuid;
begin
  select count(*) into v_before from player_sanctions where user_id = p_user and kind = 'warning';
  insert into player_sanctions (user_id, kind, reason) values (p_user, 'warning', btrim(p_reason))
  returning id into v_id;
  return private.log_sanction('warn', v, v_id, jsonb_build_object('warnings', v_before),
                              jsonb_build_object('warnings', v_before + 1), btrim(p_reason));
end $$;
revoke execute on function admin_warn_player(uuid, text) from public, anon;
grant execute on function admin_warn_player(uuid, text) to authenticated;

-- p_length: '7_days', '30_days' or 'for_good', in full: a missing length never bans for good.
create function admin_suspend_player(p_user uuid, p_length text, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v profiles := private.sanctioned_player(p_user, p_reason);
  v_id uuid;
begin
  if p_length is null or p_length not in ('7_days', '30_days', 'for_good') then
    raise exception 'unknown length' using errcode = '22023';
  end if;
  if private.is_suspended(p_user) then
    raise exception 'already suspended' using errcode = 'FT130';
  end if;
  insert into player_sanctions (user_id, kind, reason, ends_at)
  values (p_user, 'suspension', btrim(p_reason),
          case p_length when '7_days' then now() + interval '7 days'
                        when '30_days' then now() + interval '30 days' end)
  returning id into v_id;
  perform private.follow_suspension(p_user);
  return private.log_sanction('suspend', v, v_id, jsonb_build_object('suspension', null),
                              jsonb_build_object('suspension', p_length), btrim(p_reason));
end $$;
revoke execute on function admin_suspend_player(uuid, text, text) from public, anon;
grant execute on function admin_suspend_player(uuid, text, text) to authenticated;

create function private.suspension_length(s player_sanctions) returns text
language sql immutable set search_path = public as $$
  select case when s.ends_at is null then 'for_good'
              when s.ends_at - s.starts_at > interval '8 days' then '30_days'
              else '7_days' end
$$;
revoke execute on function private.suspension_length(player_sanctions)
  from public, anon, authenticated;

create function admin_lift_suspension(p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v profiles;
  v_suspension player_sanctions;
begin
  if not is_admin() then
    raise exception 'only an admin lifts a suspension' using errcode = '42501';
  end if;
  select * into v from profiles where id = p_user for update;
  if not found then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  v_suspension := private.running_suspension(p_user);
  if v_suspension.id is null then
    raise exception 'not suspended' using errcode = 'FT131';
  end if;
  update player_sanctions set lifted_at = now() where id = v_suspension.id;
  perform private.follow_suspension(p_user);
  return private.log_sanction('lift', v, v_suspension.id,
    jsonb_build_object('suspension', private.suspension_length(v_suspension)),
    jsonb_build_object('suspension', null), null);
end $$;
revoke execute on function admin_lift_suspension(uuid) from public, anon;
grant execute on function admin_lift_suspension(uuid) to authenticated;

-- The « Bloquer » button of the players' page, until the player's file (#1324) asks for a length
-- and a reason: a suspension for good, by the functions above.
create or replace function admin_set_player_blocked(p_user uuid, p_blocked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin blocks a player' using errcode = '42501';
  end if;
  if not exists (select 1 from profiles where id = p_user and not is_admin) then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  -- Asked twice, nothing more to do.
  if p_blocked and not private.is_blocked(p_user) then
    perform admin_suspend_player(p_user, 'for_good', 'Compte bloqué par l''équipe');
  elsif not p_blocked and private.is_suspended(p_user) then
    perform admin_lift_suspension(p_user);
  end if;
end $$;

-- « Annuler » from the Historique. The state must be the one the line left (FT070 otherwise).
create function private.undo_player_sanction(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_player uuid := (v.payload ->> 'player')::uuid;
  v_sanction uuid := (v.payload ->> 'sanction')::uuid;
begin
  perform 1 from profiles where id = v_player for update;
  if v.payload ->> 'action' = 'lift' then
    -- Back in force until its end: not over, nor replaced by another one, nor for an admin.
    update player_sanctions set lifted_at = null, read_at = null
    where id = v_sanction and lifted_at is not null and (ends_at is null or ends_at > now())
      and not private.is_suspended(v_player)
      and not exists (select 1 from profiles where id = v_player and is_admin);
  else
    delete from player_sanctions where id = v_sanction and lifted_at is null;
  end if;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.follow_suspension(v_player);
  perform private.log_admin_change('moderate_player', null,
    v.payload || jsonb_build_object('action', 'undo_' || (v.payload ->> 'action')),
    null, null, false);
end $$;
revoke execute on function private.undo_player_sanction(admin_actions)
  from public, anon, authenticated;

-- What the player reads -----------------------------------------------------------

-- Their own sanctions: the suspension that runs first, then the messages not closed yet, then the
-- latest. `running` is the clock of the database, the one that refuses.
create function my_sanctions()
returns table (id uuid, kind text, reason text, starts_at timestamptz, ends_at timestamptz,
               lifted_at timestamptz, running boolean, read boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.kind, s.reason, s.starts_at, s.ends_at, s.lifted_at, r.running,
         s.read_at is not null
  from player_sanctions s
  cross join lateral (select s.kind = 'suspension' and s.lifted_at is null
                             and (s.ends_at is null or s.ends_at > now()) as running) r
  where s.user_id = auth.uid()
  order by r.running desc, s.read_at is not null, s.starts_at desc, s.id
  limit 20
$$;
revoke execute on function my_sanctions() from public, anon;
grant execute on function my_sanctions() to authenticated;

-- « J'ai compris »: a warning, or a suspension once over. One that runs stays unread: its end is
-- still to be told.
create function mark_my_sanction_read(p_sanction uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  update player_sanctions set read_at = now()
  where id = p_sanction and user_id = auth.uid() and read_at is null
    and (kind = 'warning' or lifted_at is not null or ends_at <= now());
end $$;
revoke execute on function mark_my_sanction_read(uuid) from public, anon;
grant execute on function mark_my_sanction_read(uuid) to authenticated;

-- As in 20261225151320_discipline_rules.sql, with the sanctions of a player.
create or replace function admin_undo_action(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v admin_actions;
  v_key text;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select * into v from admin_actions where id = p_id;
  if not found then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  if not v.reversible or v.before is null or v.after is null then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  if exists (select 1 from admin_actions where undoes = p_id) then
    raise exception 'already undone' using errcode = 'FT069';
  end if;
  select k into v_key from jsonb_object_keys(v.before) k limit 1;
  perform set_config('ftp.undoes', p_id::text, true);
  case v.action
    when 'set_rule' then
      perform private.undo_scale_change(v);
    when 'set_tolerance' then
      perform private.undo_discipline_rules(v);
    when 'set_joker' then
      if (select active from jokers where game = v.payload ->> 'game' and kind = v_key)
         is distinct from (v.after ->> v_key)::boolean then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform set_joker_active(v.payload ->> 'game', v_key, (v.before ->> v_key)::boolean);
    when 'moderate_club' then
      perform private.undo_club_line(v);
    when 'edit_athlete' then
      perform private.undo_meeting_import(v);
    when 'exclude_from_ranking' then
      perform private.undo_ranking_exclusion(v);
    when 'dismiss_podium_flag' then
      perform private.undo_podium_flag_dismissal(v);
    when 'edit_competition' then
      perform private.undo_program_import(v);
    when 'moderate_player' then
      perform private.undo_player_sanction(v);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  raise exception 'already undone' using errcode = 'FT069';
end $$;
