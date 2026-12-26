-- #2388: a player reports an offensive or misleading pseudo from the player's card (mock-ups
-- boards/2380, screens 6 to 9), and the admin replaces it with a warning.
-- - a report names a pseudo, never a player id (the rankings give none to the browser), with one of
--   three reasons and no free text. One per player and pseudo: a pseudo changed since is another one;
-- - only the reports on the pseudo a player has now wait for the admin, grouped by pseudo;
-- - nobody but the database reads who reported, and no number of reports sanctions a player;
-- - the admin replaces the pseudo by « Joueur_ » and digits: a warning with its reason, one
--   reversible line of the Historique. This player cannot take the former pseudo back.
-- Error codes: 42501 not signed in / not an admin, P0002 no other player has this pseudo (or unknown
-- player), 22023 invalid reason, FT014 the player is suspended, FT035 too many reports, FT132 a
-- pseudo the team replaced, FT133 the pseudo is already the one the team gave.

-- 1. The reports ----------------------------------------------------------------------------------

create table pseudo_reports (
  player_id    uuid not null references profiles(id) on delete cascade,
  -- As it was when reported.
  pseudo       text not null,
  user_id      uuid not null references profiles(id) on delete cascade,
  -- Same list as src/domain/pseudo-report.ts.
  reason       text not null check (reason in ('offensive', 'impersonation', 'advertising')),
  created_at   timestamptz not null default now(),
  -- « Rien à reprocher »: it stays, so that the same player does not report it again.
  dismissed_at timestamptz,
  primary key (player_id, pseudo, user_id),
  check (player_id <> user_id)
);
create index pseudo_reports_user on pseudo_reports (user_id, created_at);
-- No policy: read and written through the functions below only.
alter table pseudo_reports enable row level security;
revoke all on pseudo_reports from anon, authenticated;
create trigger refuse_suspended before insert on pseudo_reports
for each row execute function private.refuse_suspended_player();

-- As in 20261115080000_report_and_device_caps.sql, with the pseudos.
create or replace function private.check_report_limit() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if (select count(*) from league_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours')
   + (select count(*) from moment_reaction_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours')
   + (select count(*) from pseudo_reports
      where user_id = auth.uid() and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too many reports' using errcode = 'FT035';
  end if;
end $$;

create function report_pseudo(p_pseudo text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_player uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('offensive', 'impersonation', 'advertising') then
    raise exception 'unknown reason' using errcode = '22023';
  end if;
  select id into v_player from profiles where pseudo = p_pseudo and id <> auth.uid();
  if v_player is null then
    raise exception 'no other player has this pseudo' using errcode = 'P0002';
  end if;
  if exists (select 1 from pseudo_reports
             where player_id = v_player and pseudo = p_pseudo and user_id = auth.uid()) then
    return;
  end if;
  perform private.check_report_limit();
  insert into pseudo_reports (player_id, pseudo, user_id, reason)
  values (v_player, p_pseudo, auth.uid(), p_reason)
  on conflict do nothing;
end $$;
revoke execute on function report_pseudo(text, text) from public, anon;
grant execute on function report_pseudo(text, text) to authenticated;

-- The pseudos I reported and that their player still has.
create function my_pseudo_reports() returns table (pseudo text)
language sql stable security definer set search_path = public as $$
  select p.pseudo
  from pseudo_reports r join profiles p on p.id = r.player_id and p.pseudo = r.pseudo
  where r.user_id = auth.uid()
  order by r.created_at desc
$$;
revoke execute on function my_pseudo_reports() from public, anon;
grant execute on function my_pseudo_reports() to authenticated;

-- 2. What waits for the admin -----------------------------------------------------------------------

-- As in 20261226141323_admin_player_search.sql, with the pseudos.
create or replace view private.player_reports as
  select l.owner_id as user_id, l.id as league_id, null::uuid as reaction_id, null::uuid as pseudo_of
  from league_reports lr join leagues l on l.id = lr.league_id
  union all
  select r.user_id, null, r.id, null
  from moment_reaction_reports rr join moment_reactions r on r.id = rr.reaction_id
  where rr.dismissed_at is null and r.hidden_at is null
  union all
  select p.id, null, null, p.id
  from pseudo_reports pr join profiles p on p.id = pr.player_id and p.pseudo = pr.pseudo
  where pr.dismissed_at is null;

-- The counter and the file of a player: rewritten from their current definition, one passage each,
-- so nothing else changes; a passage not found (or found twice) stops the migration.
do $$
declare
  v record;
  v_def text;
begin
  for v in
    select * from (values
      ('admin_player_counts()', 'coalesce(r.league_id, r.reaction_id)',
       'coalesce(r.league_id, r.reaction_id, r.pseudo_of)'),
      -- One line for the pseudo, with the reason given most often.
      ('admin_player_file(uuid)', 'group by mr.id, l.id) r)',
       'group by mr.id, l.id
              union all
              select pr.player_id, ''pseudo'', mode() within group (order by pr.reason), null,
                     count(*), max(pr.created_at)
              from pseudo_reports pr
              where pr.player_id = p.id and pr.pseudo = p.pseudo and pr.dismissed_at is null
              group by pr.player_id) r)')
    ) as t(fn, was, becomes)
  loop
    v_def := pg_get_functiondef(v.fn::regprocedure);
    if (length(v_def) - length(replace(v_def, v.was, ''))) / length(v.was) <> 1 then
      raise exception 'passage not found once in %', v.fn;
    end if;
    execute replace(v_def, v.was, v.becomes);
  end loop;
end $$;

-- « Rien à reprocher »: the reports on the pseudo the player has now. Nothing waiting: no change.
create function admin_dismiss_pseudo_reports(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_pseudo text;
begin
  if not is_admin() then
    raise exception 'only an admin dismisses reports' using errcode = '42501';
  end if;
  select pseudo into v_pseudo from profiles where id = p_user;
  if v_pseudo is null then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  update pseudo_reports set dismissed_at = now()
  where player_id = p_user and pseudo = v_pseudo and dismissed_at is null;
  if found then
    perform private.log_admin_change('moderate_player', null,
      jsonb_build_object('player', p_user, 'pseudo', v_pseudo, 'action', 'dismiss_reports'),
      null, null, false);
  end if;
end $$;
revoke execute on function admin_dismiss_pseudo_reports(uuid) from public, anon;
grant execute on function admin_dismiss_pseudo_reports(uuid) to authenticated;

-- 3. The pseudo replaced ------------------------------------------------------------------------------

-- The warning of a player whose pseudo was replaced: the one refused to them from now on, and the
-- provisional one.
alter table player_sanctions
  add column old_pseudo text,
  add column new_pseudo text,
  add check ((old_pseudo is null) = (new_pseudo is null)),
  add check (new_pseudo is null or kind = 'warning');

-- « Kiko bis », « KIKÔ_BIS » and « kiko.bis » are the same pseudo for the one who lost it.
create function private.pseudo_key(p_pseudo text) returns text
language sql stable set search_path = public as $$
  select regexp_replace(lower(extensions.unaccent(p_pseudo)), '[^a-z0-9]', '', 'g')
$$;
revoke execute on function private.pseudo_key(text) from public, anon, authenticated;

create function private.refuse_replaced_pseudo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from player_sanctions s
             where s.user_id = new.id
               and private.pseudo_key(s.old_pseudo) = private.pseudo_key(new.pseudo)) then
    raise exception 'pseudo replaced by the team' using errcode = 'FT132';
  end if;
  return new;
end $$;
revoke execute on function private.refuse_replaced_pseudo() from public, anon, authenticated;
create trigger refuse_replaced_pseudo before update of pseudo on profiles
for each row when (new.pseudo is distinct from old.pseudo)
execute function private.refuse_replaced_pseudo();

-- It takes over admin_rename_player (#1213), whose pseudo was typed by the admin and told without a
-- reason. The player's reports leave the queue with the former pseudo.
drop function admin_rename_player(uuid, text);

create function admin_replace_pseudo(p_user uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v profiles := private.sanctioned_player(p_user, p_reason);
  v_new text;
  v_id uuid;
begin
  if exists (select 1 from player_sanctions where user_id = p_user and new_pseudo = v.pseudo) then
    raise exception 'pseudo already replaced' using errcode = 'FT133';
  end if;
  -- Four digits; six when the draws keep finding pseudos taken.
  for v_try in 1..40 loop
    v_new := 'Joueur_' || case when v_try <= 20 then 1000 + floor(random() * 9000)::int
                               else 100000 + floor(random() * 900000)::int end;
    begin
      update profiles set pseudo = v_new where id = p_user;
      exit;
    exception when unique_violation then
      if v_try = 40 then raise; end if;
    end;
  end loop;
  insert into player_sanctions (user_id, kind, reason, old_pseudo, new_pseudo)
  values (p_user, 'warning', btrim(p_reason), v.pseudo, v_new)
  returning id into v_id;
  return private.log_sanction('rename', v, v_id, jsonb_build_object('pseudo', v.pseudo),
                              jsonb_build_object('pseudo', v_new), btrim(p_reason));
end $$;
revoke execute on function admin_replace_pseudo(uuid, text) from public, anon;
grant execute on function admin_replace_pseudo(uuid, text) to authenticated;

-- As in 20261226152380_player_suspensions.sql, with the pseudo given back.
create or replace function private.undo_player_sanction(v admin_actions) returns void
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
  -- The warning is gone: the former pseudo is no longer refused. Unless the player chose another
  -- one, or somebody took it.
  if found and v.payload ->> 'action' = 'rename' then
    begin
      update profiles set pseudo = v.before ->> 'pseudo'
      where id = v_player and pseudo = v.after ->> 'pseudo';
    exception when unique_violation then
      raise exception 'changed since' using errcode = 'FT070';
    end;
  end if;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.follow_suspension(v_player);
  perform private.log_admin_change('moderate_player', null,
    v.payload || jsonb_build_object('action', 'undo_' || (v.payload ->> 'action')),
    null, null, false);
end $$;

-- As in 20261226152380_player_suspensions.sql, with the provisional pseudo while it is theirs.
drop function my_sanctions();
create function my_sanctions()
returns table (id uuid, kind text, reason text, starts_at timestamptz, ends_at timestamptz,
               lifted_at timestamptz, running boolean, read boolean, new_pseudo text)
language sql stable security definer set search_path = public as $$
  select s.id, s.kind, s.reason, s.starts_at, s.ends_at, s.lifted_at, r.running,
         s.read_at is not null, case when s.new_pseudo = p.pseudo then s.new_pseudo end
  from player_sanctions s
  join profiles p on p.id = s.user_id
  cross join lateral (select s.kind = 'suspension' and s.lifted_at is null
                             and (s.ends_at is null or s.ends_at > now()) as running) r
  where s.user_id = auth.uid()
  order by r.running desc, s.read_at is not null, s.starts_at desc, s.id
  limit 20
$$;
revoke execute on function my_sanctions() from public, anon;
grant execute on function my_sanctions() to authenticated;
