-- #2263 (break check v0.63, #2070): the creator of a Manager league could hand the team of any
-- participant, even an active one, to anyone. Decision of the owner of 23 Dec. 2026:
--  - inactive: the player validated no lineup themselves on the last 2 matchdays played (locked)
--    of the league; a lineup carried over by the app (#1034, carried_from) does not count. Until
--    2 matchdays are played: no lineup validated and no bid at the mercato;
--  - the creator invites a replacement for an inactive player only; the admin keeps the right
--    without condition; a player who asks to go is replaced as soon as the invitee accepts;
--  - otherwise the player is told on the home page and has 48 hours to refuse: the invitee takes
--    the team only once these 48 hours have passed without refusal. Validating a lineup is a
--    refusal; the invitation lasts 48 hours more after the notice for the invitee to take over.
-- Error codes, beside those of 20261223130000_manager_replacement: FT085 the player is active
-- (the creator cannot replace them), FT086 the notice of 48 hours is still running.

-- 1. The two numbers of the rule, defined here only.
create function private.manager_inactive_matchdays() returns int
language sql immutable set search_path = public as $$ select 2 $$;
revoke execute on function private.manager_inactive_matchdays() from public, anon, authenticated;

create function private.manager_replacement_notice() returns interval
language sql immutable set search_path = public as $$ select interval '48 hours' $$;
revoke execute on function private.manager_replacement_notice() from public, anon, authenticated;

-- 2. Whether p_user is inactive in the league.
create function private.manager_inactive(p_league uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with played as (
    select d.competition_id
    from (select distinct m.competition_id from manager_matchdays m
          where m.league_id = p_league and m.competition_id is not null
            and private.manager_lineup_lock(m.competition_id) <= now()) d
    order by private.manager_lineup_lock(d.competition_id) desc
    limit private.manager_inactive_matchdays()
  )
  select case
    when (select count(*) from played) >= private.manager_inactive_matchdays() then
      not exists (select 1 from manager_lineups l
                  join played p on p.competition_id = l.competition_id
                  where l.league_id = p_league and l.user_id = p_user
                    and l.carried_from is null)
    else
      not exists (select 1 from manager_lineups l
                  where l.league_id = p_league and l.user_id = p_user
                    and l.carried_from is null)
      and not exists (select 1 from manager_bids b
                      where b.league_id = p_league and b.user_id = p_user)
      -- An athlete given at no cost (#1029, amount 0) was not bid on.
      and not exists (select 1 from manager_awards w
                      where w.league_id = p_league and w.user_id = p_user and w.amount > 0)
  end
$$;
revoke execute on function private.manager_inactive(uuid, uuid) from public, anon, authenticated;

-- 3. The creator acts for an inactive player only.
create or replace function private.may_replace(p_league uuid, p_leaving uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from manager_members where league_id = p_league and user_id = p_leaving)
     and (auth.uid() = p_leaving
          or is_admin()
          or (exists (select 1 from manager_leagues where id = p_league and owner_id = auth.uid())
              and private.manager_inactive(p_league, p_leaving)))
$$;
revoke execute on function private.may_replace(uuid, uuid) from public, anon, authenticated;

-- 4. The notice of the player replaced by the creator, and their refusal.
alter table manager_replacements add column notice_until timestamptz;
alter table manager_replacements drop constraint manager_replacements_status_check;
alter table manager_replacements add constraint manager_replacements_status_check
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired', 'refused'));

create or replace function invite_manager_replacement(p_league uuid, p_leaving uuid,
                                                      p_pseudo text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_invitee uuid;
  v_notice timestamptz;
  v_id uuid;
begin
  select * into v_league from manager_leagues where id = p_league for update;
  if v_league.id is not null and auth.uid() is not null and v_league.owner_id = auth.uid()
     and auth.uid() <> p_leaving and not is_admin()
     and exists (select 1 from manager_members where league_id = p_league and user_id = p_leaving)
     and not private.manager_inactive(p_league, p_leaving) then
    raise exception 'the player is active' using errcode = 'FT085';
  end if;
  if v_league.id is null or not private.may_replace(p_league, p_leaving) then
    raise exception 'no right on this place' using errcode = '42501';
  end if;
  if v_league.mercato_opened_at is null then
    raise exception 'mercato not open: leave instead' using errcode = 'FT079';
  end if;
  if exists (select 1 from manager_honours where league_id = p_league) then
    raise exception 'season over' using errcode = 'FT083';
  end if;
  select id into v_invitee from profiles
  where lower(pseudo) = lower(btrim(coalesce(p_pseudo, ''))) and blocked_at is null;
  if v_invitee is null then
    raise exception 'no such player' using errcode = 'FT081';
  end if;
  if exists (select 1 from manager_members where league_id = p_league and user_id = v_invitee)
  then
    raise exception 'already in the league' using errcode = 'FT080';
  end if;
  perform private.expire_manager_replacements(p_league);
  if exists (select 1 from manager_replacements
             where league_id = p_league and leaving_id = p_leaving and status = 'pending') then
    raise exception 'an invitation is pending' using errcode = 'FT082';
  end if;
  -- The player who asks to go, or the admin, needs no notice; the creator does.
  if auth.uid() <> p_leaving and not is_admin() then
    v_notice := now() + private.manager_replacement_notice();
  end if;
  insert into manager_replacements (league_id, leaving_id, invitee_id, invited_by, notice_until,
                                    expires_at)
  values (p_league, p_leaving, v_invitee, auth.uid(), v_notice,
          coalesce(v_notice, now()) + interval '48 hours')
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function invite_manager_replacement(uuid, uuid, text) from public, anon;
grant execute on function invite_manager_replacement(uuid, uuid, text) to authenticated;

-- The player who goes (who refuses, when the creator invited), the one who invited, the creator
-- or the admin withdraws a pending invitation. Withdrawing keeps the player in: the creator may do
-- it even for an active player.
create or replace function cancel_manager_replacement(p_invitation uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_row manager_replacements;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into v_row from manager_replacements where id = p_invitation for update;
  if v_row.id is null or v_row.status <> 'pending' then
    return;
  end if;
  if not (auth.uid() = v_row.leaving_id or auth.uid() = v_row.invited_by or is_admin()
          or exists (select 1 from manager_leagues
                     where id = v_row.league_id and owner_id = auth.uid())) then
    raise exception 'no right on this invitation' using errcode = '42501';
  end if;
  update manager_replacements
  set status = case when auth.uid() = v_row.leaving_id and v_row.notice_until is not null
                    then 'refused' else 'cancelled' end,
      answered_at = now()
  where id = p_invitation;
end $$;
revoke execute on function cancel_manager_replacement(uuid) from public, anon;
grant execute on function cancel_manager_replacement(uuid) to authenticated;

-- A lineup the player validates themselves refuses the invitation the creator sent for them.
create function private.refuse_manager_replacement_on_lineup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.validated_at is not distinct from old.validated_at then
    return null;
  end if;
  update manager_replacements set status = 'refused', answered_at = now()
  where league_id = new.league_id and leaving_id = new.user_id and status = 'pending'
    and notice_until is not null;
  return null;
end $$;
revoke execute on function private.refuse_manager_replacement_on_lineup()
  from public, anon, authenticated;
create trigger trg_manager_lineup_refuses_replacement
  after insert or update of validated_at on manager_lineups
  for each row when (new.carried_from is null)
  execute function private.refuse_manager_replacement_on_lineup();

-- 5. The invitee takes the team once the notice has passed without refusal.
create or replace function answer_manager_replacement(p_invitation uuid, p_accept boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_row manager_replacements;
  v_league manager_leagues;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into v_row from manager_replacements where id = p_invitation;
  if v_row.id is null or v_row.invitee_id is distinct from auth.uid() then
    raise exception 'not your invitation' using errcode = '42501';
  end if;
  -- The league first, then the invitation: the order of invite_manager_replacement.
  select * into v_league from manager_leagues where id = v_row.league_id for update;
  select * into v_row from manager_replacements where id = p_invitation for update;
  if v_row.status <> 'pending' or v_row.expires_at <= now()
     or not exists (select 1 from manager_members
                    where league_id = v_row.league_id and user_id = v_row.leaving_id) then
    raise exception 'invitation no longer pending' using errcode = 'FT084';
  end if;
  if not p_accept then
    update manager_replacements set status = 'declined', answered_at = now()
    where id = p_invitation;
    return v_row.league_id;
  end if;
  if v_row.notice_until is not null then
    if v_row.notice_until > now() then
      raise exception 'the notice is running' using errcode = 'FT086';
    end if;
    -- A player active again (a bid before the 2 matchdays) keeps their team.
    if not private.manager_inactive(v_row.league_id, v_row.leaving_id) then
      raise exception 'invitation no longer pending' using errcode = 'FT084';
    end if;
  end if;
  if private.is_blocked(auth.uid()) then
    raise exception 'no such player' using errcode = 'FT081';
  end if;
  if exists (select 1 from manager_members
             where league_id = v_row.league_id and user_id = auth.uid()) then
    raise exception 'already in the league' using errcode = 'FT080';
  end if;
  if exists (select 1 from manager_honours where league_id = v_row.league_id) then
    raise exception 'season over' using errcode = 'FT083';
  end if;

  perform set_config('ftp.manager_replace', 'on', true);
  update manager_members set user_id = auth.uid()
  where league_id = v_row.league_id and user_id = v_row.leaving_id;
  update manager_fixtures set home_id = auth.uid()
  where league_id = v_row.league_id and home_id = v_row.leaving_id;
  update manager_fixtures set away_id = auth.uid()
  where league_id = v_row.league_id and away_id = v_row.leaving_id;
  if v_league.owner_id = v_row.leaving_id then
    update manager_leagues set owner_id = auth.uid() where id = v_row.league_id;
  end if;
  perform set_config('ftp.manager_replace', 'off', true);

  update manager_replacements set status = 'accepted', answered_at = now()
  where id = p_invitation;
  -- Other invitations sent to the new participant in this league have no object any more.
  update manager_replacements set status = 'cancelled', answered_at = now()
  where league_id = v_row.league_id and invitee_id = auth.uid() and status = 'pending';
  return v_row.league_id;
end $$;
revoke execute on function answer_manager_replacement(uuid, boolean) from public, anon;
grant execute on function answer_manager_replacement(uuid, boolean) to authenticated;

-- 6. The place and the invitations received, with when the invitee may take the team.
drop function manager_replacement_place(uuid, uuid);
create function manager_replacement_place(p_league uuid, p_leaving uuid)
returns table (
  league_name text, leaving_pseudo text, leaving_bib_number int, leaving_bib_color text,
  leaving_is_owner boolean, mercato_open boolean, rank int, members int, points int,
  athletes int, rounds_left int, rounds_total int, invitation_id uuid, invitee_pseudo text,
  invitee_bib_number int, invitee_bib_color text, expires_at timestamptz,
  takes_over_at timestamptz
)
language plpgsql security definer set search_path = public as $$
begin
  if not private.may_replace(p_league, p_leaving) then
    raise exception 'no right on this place' using errcode = '42501';
  end if;
  return query
    select l.name, p.pseudo, p.bib_number::int, p.bib_color::text, l.owner_id = p_leaving,
           l.mercato_opened_at is not null, n.rank, n.members, n.points, n.athletes,
           n.rounds_left, n.rounds_total, r.id, i.pseudo, i.bib_number::int, i.bib_color::text,
           r.expires_at, r.notice_until
    from manager_leagues l
    join profiles p on p.id = p_leaving
    cross join private.manager_replacement_numbers(p_league, p_leaving) n
    left join manager_replacements r on r.league_id = l.id and r.leaving_id = p_leaving
      and r.status = 'pending' and r.expires_at > now()
    left join profiles i on i.id = r.invitee_id
    where l.id = p_league;
end $$;
revoke execute on function manager_replacement_place(uuid, uuid) from public, anon;
grant execute on function manager_replacement_place(uuid, uuid) to authenticated;

drop function my_manager_replacement_invitations();
create function my_manager_replacement_invitations()
returns table (
  id uuid, league_id uuid, league_name text, leaving_pseudo text, leaving_bib_number int,
  leaving_bib_color text, leaving_is_owner boolean, rank int, members int, points int,
  athletes int, rounds_left int, rounds_total int, expires_at timestamptz,
  takes_over_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select r.id, r.league_id, l.name, p.pseudo, p.bib_number::int, p.bib_color::text,
         l.owner_id = r.leaving_id, n.rank, n.members, n.points, n.athletes, n.rounds_left,
         n.rounds_total, r.expires_at, r.notice_until
  from manager_replacements r
  join manager_leagues l on l.id = r.league_id
  join profiles p on p.id = r.leaving_id
  cross join private.manager_replacement_numbers(r.league_id, r.leaving_id) n
  where r.invitee_id = auth.uid() and r.status = 'pending' and r.expires_at > now()
  order by r.expires_at
$$;
revoke execute on function my_manager_replacement_invitations() from public, anon;
grant execute on function my_manager_replacement_invitations() to authenticated;

-- 7. The invitations the creator sent for the signed-in player, which they may refuse: shown on
-- the home page. The invitee's pseudo and bib only.
create function my_manager_replacement_notices()
returns table (
  id uuid, league_id uuid, league_name text, invitee_pseudo text, invitee_bib_number int,
  invitee_bib_color text, notice_until timestamptz
)
language sql stable security definer set search_path = public as $$
  select r.id, r.league_id, l.name, i.pseudo, i.bib_number::int, i.bib_color::text,
         r.notice_until
  from manager_replacements r
  join manager_leagues l on l.id = r.league_id
  join profiles i on i.id = r.invitee_id
  where r.leaving_id = auth.uid() and r.status = 'pending' and r.notice_until is not null
    and r.expires_at > now()
  order by r.notice_until
$$;
revoke execute on function my_manager_replacement_notices() from public, anon;
grant execute on function my_manager_replacement_notices() to authenticated;

-- 8. The participants the signed-in player may replace: the link on their name shows only then.
create function manager_replaceable(p_league uuid) returns table (user_id uuid)
language sql stable security definer set search_path = public as $$
  select m.user_id from manager_members m
  where m.league_id = p_league and private.may_replace(p_league, m.user_id)
$$;
revoke execute on function manager_replaceable(uuid) from public, anon;
grant execute on function manager_replaceable(uuid) to authenticated;
