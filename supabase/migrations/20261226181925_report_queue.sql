-- #1925: the reports of the players, handled one after another (mock-up boards/1323,
-- « Signalements »): the back-office shows one report and what to decide, one tap does it all.
-- - three things are reported: a public league (its name), a reaction or a preset message of a
--   feed, a pseudo. The queue says how many players reported each, never which ones;
-- - admin_decide_report renames the league or hides the reaction, and sanctions the author, at once.
--   « content » does it without a sanction: the author is an admin. « dismiss »: nothing to blame;
-- - one line of the Historique for it all, and admin_undo_action undoes it all, or nothing.
-- The functions that handled one kind of report each, without a sanction nor an undoing, are gone.
-- Error codes: 42501 not an admin, 22023 unknown kind or decision, or invalid reason, P0002 the
-- author is an admin, FT134 nothing waits on it (handled already, or gone), FT130 already suspended,
-- FT133 the pseudo is already the one the team gave; those of admin_undo_action (FT068 to FT070).

-- 1. The queue ------------------------------------------------------------------------------------

-- One row per thing reported that waits. `code`: the reaction or the message, or the reason given
-- most often for a pseudo.
create view private.waiting_reports as
  select 'league' as kind, l.id as target_id, l.owner_id as author_id, null::text as code,
         l.name as league, null::text as moment, count(*) as players,
         min(lr.created_at) as first_at, max(lr.created_at) as last_at
  from league_reports lr join leagues l on l.id = lr.league_id
  group by l.id
  union all
  select r.kind, r.id, r.user_id, r.code, l.name, m.kind, count(*),
         min(rr.created_at), max(rr.created_at)
  from moment_reaction_reports rr
  join moment_reactions r on r.id = rr.reaction_id
  join leagues l on l.id = r.league_id
  join league_moments m on m.league_id = r.league_id and m.key = r.moment_key
  where rr.dismissed_at is null and r.hidden_at is null
  group by r.id, l.id, m.id
  union all
  select 'pseudo', p.id, p.id, mode() within group (order by pr.reason), null, null, count(*),
         min(pr.created_at), max(pr.created_at)
  from pseudo_reports pr join profiles p on p.id = pr.player_id and p.pseudo = pr.pseudo
  where pr.dismissed_at is null
  group by p.id;
revoke all on private.waiting_reports from public, anon, authenticated;

-- How many wait, and the first one: the most reported, then the oldest. p_author: only what waits on
-- this player, from their file.
create function admin_next_report(p_author uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the reports' using errcode = '42501';
  end if;
  return (
    with waiting as materialized (
      select * from private.waiting_reports w where p_author is null or w.author_id = p_author
    )
    select jsonb_build_object('left', (select count(*) from waiting), 'report', (
      select jsonb_build_object('kind', w.kind, 'id', w.target_id, 'code', w.code,
               'league', w.league, 'moment', w.moment, 'players', w.players, 'last_at', w.last_at,
               'author', jsonb_build_object('id', p.id, 'pseudo', p.pseudo,
                 'is_admin', p.is_admin, 'joined_at', p.created_at,
                 'suspended', private.is_suspended(p.id),
                 -- The team gave them this pseudo: it is not replaced again.
                 'provisional', exists (select 1 from player_sanctions s
                                        where s.user_id = p.id and s.new_pseudo = p.pseudo),
                 'warnings', (select count(*) from player_sanctions s
                              where s.user_id = p.id and s.kind = 'warning'),
                 'suspensions', (select count(*) from player_sanctions s
                                 where s.user_id = p.id and s.kind = 'suspension'),
                 'last_sanction_at', (select max(s.starts_at) from player_sanctions s
                                      where s.user_id = p.id)))
      from waiting w join profiles p on p.id = w.author_id
      order by w.players desc, w.first_at, w.target_id
      limit 1)));
end $$;
revoke execute on function admin_next_report(uuid) from public, anon;
grant execute on function admin_next_report(uuid) to authenticated;

-- 2. Deciding -------------------------------------------------------------------------------------

-- The reports on a league leave league_reports once handled, so that the league can be reported
-- again under its new name. They wait here for « Annuler », with the line that handled them.
create table private.handled_league_reports (
  line_id    uuid not null references admin_actions(id),
  league_id  uuid not null references leagues(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null,
  primary key (line_id, user_id)
);
create index on private.handled_league_reports (league_id);
create index on private.handled_league_reports (user_id);
alter table private.handled_league_reports enable row level security;
revoke all on private.handled_league_reports from public, anon, authenticated;

-- p_target: the league, the reaction, or the player whose pseudo is reported. The line of the
-- Historique, and the new name if there is one.
create function admin_decide_report(p_kind text, p_target uuid, p_decision text,
                                    p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_report private.waiting_reports;
  v_player profiles;
  v_line uuid := gen_random_uuid();
  v_sanction uuid;
  v_renamed text;
  v_before jsonb := '{}';
  v_after jsonb := '{}';
  v_warnings int;
begin
  if not is_admin() then
    raise exception 'only an admin handles the reports' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('league', 'emoji', 'message', 'pseudo')
     or p_decision is null or p_decision not in ('warn', 'suspend', 'content', 'dismiss')
     or (p_kind = 'pseudo' and p_decision not in ('warn', 'dismiss')) then
    raise exception 'unknown kind or decision' using errcode = '22023';
  end if;

  -- What is reported, locked: two taps, or two admins, wait for each other; the second one finds
  -- nothing that waits.
  if p_kind = 'league' then
    perform 1 from leagues where id = p_target for update;
  elsif p_kind = 'pseudo' then
    perform 1 from profiles where id = p_target for update;
  else
    perform 1 from moment_reactions where id = p_target for update;
  end if;
  select * into v_report from private.waiting_reports
  where kind = p_kind and target_id = p_target;
  if not found then
    raise exception 'nothing waits' using errcode = 'FT134';
  end if;

  -- The pseudo replaced has its own line and its own undoing (#2388): its reports wait again with it.
  if p_kind = 'pseudo' and p_decision = 'warn' then
    v_line := admin_replace_pseudo(p_target, p_reason);
    return jsonb_build_object('line', v_line,
      'renamed', (select pseudo from profiles where id = p_target));
  end if;

  if p_decision = 'dismiss' then
    v_before := jsonb_build_object('reports', v_report.players);
    v_after := jsonb_build_object('reports', 0);
  elsif p_kind = 'league' then
    v_renamed := 'Ligue ' || 1000 + floor(random() * 9000)::int;
    update leagues set name = v_renamed where id = p_target;
    v_before := jsonb_build_object('league', v_report.league);
    v_after := jsonb_build_object('league', v_renamed);
  else
    update moment_reactions set hidden_at = now() where id = p_target;
    v_before := '{"hidden": false}';
    v_after := '{"hidden": true}';
  end if;

  if p_decision in ('warn', 'suspend') then
    v_player := private.sanctioned_player(v_report.author_id, p_reason);
    if p_decision = 'suspend' and private.is_suspended(v_player.id) then
      raise exception 'already suspended' using errcode = 'FT130';
    end if;
    select count(*) into v_warnings from player_sanctions
    where user_id = v_player.id and kind = 'warning';
    insert into player_sanctions (user_id, kind, reason, ends_at)
    values (v_player.id, case p_decision when 'warn' then 'warning' else 'suspension' end,
            btrim(p_reason), case p_decision when 'suspend' then now() + interval '7 days' end)
    returning id into v_sanction;
    v_before := v_before || case p_decision
      when 'warn' then jsonb_build_object('warnings', v_warnings)
      else jsonb_build_object('suspension', null) end;
    v_after := v_after || case p_decision
      when 'warn' then jsonb_build_object('warnings', v_warnings + 1)
      else jsonb_build_object('suspension', '7_days') end;
  end if;

  insert into admin_actions (id, admin_id, action, payload, before, after, reversible, reason)
  select v_line, auth.uid(),
         case when v_sanction is null and p_kind <> 'pseudo' then 'moderate_league'
              else 'moderate_player' end,
         jsonb_strip_nulls(jsonb_build_object('report', p_kind, 'target', p_target,
           'league', v_report.league, 'player', p.id, 'pseudo', p.pseudo, 'action', p_decision,
           'sanction', v_sanction)),
         v_before, v_after, true, case when v_sanction is not null then btrim(p_reason) end
  from profiles p where p.id = v_report.author_id;

  if p_kind = 'league' then
    with handled as (delete from league_reports where league_id = p_target
                     returning league_id, user_id, created_at)
    insert into private.handled_league_reports (line_id, league_id, user_id, created_at)
    select v_line, h.league_id, h.user_id, h.created_at from handled h;
  elsif p_kind = 'pseudo' then
    update pseudo_reports set dismissed_at = now()
    where player_id = p_target and dismissed_at is null
      and pseudo = (select pseudo from profiles where id = p_target);
  else
    update moment_reaction_reports set dismissed_at = now()
    where reaction_id = p_target and dismissed_at is null;
  end if;
  return jsonb_build_object('line', v_line, 'renamed', v_renamed);
end $$;
revoke execute on function admin_decide_report(text, uuid, text, text) from public, anon;
grant execute on function admin_decide_report(text, uuid, text, text) to authenticated;

-- 3. « Annuler » ----------------------------------------------------------------------------------

-- The name, the reaction, the reports and the sanction come back together. The state must be the one
-- the line left (FT070 otherwise, and nothing changes). The reports handled by a line carry its time.
create function private.undo_report_decision(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_target uuid := (v.payload ->> 'target')::uuid;
  v_dismissed boolean := v.payload ->> 'action' = 'dismiss';
  v_back int;
begin
  if v.payload ->> 'report' = 'league' then
    update leagues set name = v.payload ->> 'league'
    where id = v_target and name = coalesce(v.after ->> 'league', v.payload ->> 'league');
    if not found then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    with handled as (delete from private.handled_league_reports where line_id = v.id
                     returning league_id, user_id, created_at)
    insert into league_reports (league_id, user_id, created_at)
    select h.league_id, h.user_id, h.created_at from handled h
    -- Reported again since by the same player.
    on conflict do nothing;
  elsif v.payload ->> 'report' = 'pseudo' then
    update pseudo_reports set dismissed_at = null
    where player_id = v_target and pseudo = v.payload ->> 'pseudo' and dismissed_at = v.at;
  else
    if not v_dismissed then
      begin
        update moment_reactions set hidden_at = null where id = v_target and hidden_at = v.at;
        if not found then
          raise exception 'changed since' using errcode = 'FT070';
        end if;
      exception when unique_violation then
        -- The author sent another one in its place.
        raise exception 'changed since' using errcode = 'FT070';
      end;
    end if;
    update moment_reaction_reports set dismissed_at = null
    where reaction_id = v_target and dismissed_at = v.at;
  end if;

  if v.payload ? 'sanction' then
    -- It writes the line of the undoing.
    perform private.undo_player_sanction(v);
  else
    perform private.log_admin_change(v.action, null,
      v.payload || jsonb_build_object('action', 'undo_' || (v.payload ->> 'action')),
      null, null, false);
  end if;
end $$;
revoke execute on function private.undo_report_decision(admin_actions)
  from public, anon, authenticated;

-- admin_undo_action, rewritten from its current definition: a passage not found stops the migration.
do $$
declare
  v_def text := pg_get_functiondef('admin_undo_action(uuid)'::regprocedure);
  v_was text := '    when ''moderate_player'' then
      perform private.undo_player_sanction(v);';
begin
  if (length(v_def) - length(replace(v_def, v_was, ''))) / length(v_was) <> 1 then
    raise exception 'passage not found once in admin_undo_action';
  end if;
  execute replace(v_def, v_was, '    when ''moderate_player'', ''moderate_league'' then
      if v.payload ? ''report'' then
        perform private.undo_report_decision(v);
      else
        perform private.undo_player_sanction(v);
      end if;');
end $$;

-- 4. What the queue replaces ------------------------------------------------------------------------

drop function admin_list_moment_reports();
drop function admin_hide_moment_reaction(uuid);
drop function admin_dismiss_moment_reports(uuid);
drop function admin_dismiss_pseudo_reports(uuid);
