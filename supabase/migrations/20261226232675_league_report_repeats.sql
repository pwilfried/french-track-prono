-- #2675: a handled report on a league left league_reports without a trace the player met again: the
-- same player brought a dismissed league back at once, without limit.
-- - every way to handle the reports of a league keeps them in private.handled_league_reports;
-- - dismissed, they carry the name found harmless: the same player does not report it again;
-- - they count in the 20 reports of 24 hours.

-- The name of the league when its reports were dismissed. Null when the admin replaced the name: it
-- was at fault, and can be reported should it come back.
alter table private.handled_league_reports add column dismissed_name text;
update private.handled_league_reports h set dismissed_name = a.payload ->> 'league'
from admin_actions a
where a.id = h.line_id and a.payload ->> 'action' = 'dismiss';

-- The reports of a league leave the queue, kept with the line of the Historique that handled them.
create function private.handle_league_reports(p_league uuid, p_line uuid, p_dismissed_name text)
returns void language sql security definer set search_path = public as $$
  with handled as (delete from league_reports where league_id = p_league
                   returning league_id, user_id, created_at)
  insert into private.handled_league_reports (line_id, league_id, user_id, created_at, dismissed_name)
  select p_line, h.league_id, h.user_id, h.created_at, p_dismissed_name from handled h
$$;
revoke execute on function private.handle_league_reports(uuid, uuid, text)
  from public, anon, authenticated;

-- admin_decide_report, rewritten from its current definition: a passage not found stops the migration.
do $$
declare
  v_def text := pg_get_functiondef('admin_decide_report(text, uuid, text, text)'::regprocedure);
  v_was text := 'with handled as (delete from league_reports where league_id = p_target
                     returning league_id, user_id, created_at)
    insert into private.handled_league_reports (line_id, league_id, user_id, created_at)
    select v_line, h.league_id, h.user_id, h.created_at from handled h;';
begin
  if (length(v_def) - length(replace(v_def, v_was, ''))) / length(v_was) <> 1 then
    raise exception 'passage not found once in admin_decide_report';
  end if;
  execute replace(v_def, v_was, 'perform private.handle_league_reports(p_target, v_line,
      case p_decision when ''dismiss'' then v_report.league end);');
end $$;

-- As in 20261109090000_admin_leagues.sql, the reports kept.
create or replace function admin_dismiss_league_reports(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin dismisses reports' using errcode = '42501';
  end if;
  select name into v_name from leagues where id = p_league;
  if v_name is null then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  insert into admin_actions (admin_id, action, payload)
  values (auth.uid(), 'moderate_league',
          jsonb_build_object('league', p_league, 'name', v_name, 'action', 'dismiss_reports'))
  returning id into v_line;
  perform private.handle_league_reports(p_league, v_line, v_name);
end $$;

-- As in 20261108310000_league_reports.sql, the reports kept.
create or replace function admin_rename_league(p_league uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin renames a league' using errcode = '42501';
  end if;
  select name into v_old from leagues where id = p_league;
  if v_old is null then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if char_length(trim(p_name)) not between 2 and 40 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  if is_banned_league_name(p_name) then
    raise exception 'banned name' using errcode = 'FT010';
  end if;
  update leagues set name = trim(p_name) where id = p_league;
  insert into admin_actions (admin_id, action, payload)
  values (auth.uid(), 'moderate_league',
          jsonb_build_object('league', p_league, 'renamed_from', v_old, 'renamed_to', trim(p_name)))
  returning id into v_line;
  perform private.handle_league_reports(p_league, v_line, null);
end $$;

-- As in 20261115080000_report_and_device_caps.sql. A league dismissed for this player answers like
-- one they already reported.
create or replace function report_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from leagues where id = p_league and is_public) then
    raise exception 'unknown public league' using errcode = 'P0002';
  end if;
  if exists (select 1 from league_reports where league_id = p_league and user_id = auth.uid())
     or exists (select 1 from private.handled_league_reports h join leagues l on l.id = h.league_id
                where h.league_id = p_league and h.user_id = auth.uid()
                  and h.dismissed_name = l.name) then
    return;
  end if;
  perform private.check_report_limit();
  insert into league_reports (league_id, user_id) values (p_league, auth.uid())
  on conflict do nothing;
end $$;

-- As in 20261226172388_pseudo_reports.sql, with the handled reports on leagues.
create or replace function private.check_report_limit() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if (select count(*) from league_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours')
   + (select count(*) from private.handled_league_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours')
   + (select count(*) from moment_reaction_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours')
   + (select count(*) from pseudo_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many reports' using errcode = 'FT035';
  end if;
end $$;
