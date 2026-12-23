-- #1984 (v0.63): once the mercato of a Manager league is open, nobody leaves it (#1983): a player
-- gets replaced. The player who goes (or, for an inactive one, the creator of the league or the
-- admin) looks a player up by pseudo and invites them; the invitee sees the place, the points, the
-- size of the team and the matchdays left, never the athletes nor the lineup, and accepts or
-- declines within 48 hours. Until then nothing changes: the player who goes plays on.
-- On acceptance, the whole team passes at once: the row of the participant takes the new player,
-- and with it (on update cascade) the athletes won, the bids, the lineups and their sheets, the
-- scores, the jokers, the express transfers, the rounds finished; the head-to-heads follow, and
-- the creator's seat when the player who goes created the league. The points stay with the team,
-- and the invitation row stays as the trace (who replaced whom, invited by whom, when).
-- Error codes: 42501 not signed in or no right on this place, FT078 too many searches,
-- FT079 mercato not open (one leaves instead), FT080 the invitee is already in the league,
-- FT081 no such player (unknown or blocked), FT082 an invitation is already pending,
-- FT083 the season is over, FT084 the invitation is no longer pending.

-- 1. The rows hung on a participant follow them when the participant row changes hands.
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.contype = 'f'
      and c.confrelid in ('manager_members'::regclass, 'manager_lineups'::regclass)
      and pg_get_constraintdef(c.oid) not like '%ON UPDATE%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I %s on update cascade', r.tbl, r.conname,
                   r.def);
  end loop;
end $$;

-- 2. A locked lineup changes hands with its team: the lock holds the athletes, not the owner.
create or replace function private.enforce_manager_lineup_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  if now() >= private.manager_lineup_lock(new.competition_id)
     and coalesce(current_setting('ftp.manager_carry_over', true), '') <> 'on'
     and coalesce(current_setting('ftp.manager_replace', true), '') <> 'on' then
    raise exception 'lineup locked: the competition has started' using errcode = 'FT023';
  end if;
  return new;
end $$;
revoke execute on function private.enforce_manager_lineup_lock() from public, anon, authenticated;

-- 3. The invitations, kept as the trace of each replacement. Read through the functions only.
create table manager_replacements (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references manager_leagues(id) on delete cascade,
  leaving_id  uuid references profiles(id) on delete set null,
  invitee_id  uuid references profiles(id) on delete set null,
  invited_by  uuid references profiles(id) on delete set null,
  status      text not null default 'pending'
              check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '48 hours',
  answered_at timestamptz,
  check (leaving_id <> invitee_id)
);
create unique index manager_replacements_one_pending
  on manager_replacements (league_id, leaving_id) where status = 'pending';
create index on manager_replacements (invitee_id) where status = 'pending';
alter table manager_replacements enable row level security;
revoke all on manager_replacements from anon, authenticated;

-- The searches of a player, to refuse a run through every pseudo.
create table manager_replacement_searches (
  user_id uuid not null references profiles(id) on delete cascade,
  at      timestamptz not null default now()
);
create index on manager_replacement_searches (user_id, at);
alter table manager_replacement_searches enable row level security;
revoke all on manager_replacement_searches from anon, authenticated;

-- Whether the signed-in player may replace p_leaving in the league: themselves, the creator of
-- the league, or the admin; p_leaving must be a participant.
create function private.may_replace(p_league uuid, p_leaving uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from manager_members where league_id = p_league and user_id = p_leaving)
     and (auth.uid() = p_leaving
          or is_admin()
          or exists (select 1 from manager_leagues where id = p_league and owner_id = auth.uid()))
$$;
revoke execute on function private.may_replace(uuid, uuid) from public, anon, authenticated;

-- Pending invitations past their 48 hours are expired.
create function private.expire_manager_replacements(p_league uuid) returns void
language sql security definer set search_path = public as $$
  update manager_replacements set status = 'expired', answered_at = expires_at
  where league_id = p_league and status = 'pending' and expires_at <= now()
$$;
revoke execute on function private.expire_manager_replacements(uuid)
  from public, anon, authenticated;

-- What the invitee may know of a team: its place, its championship points (win 3, draw 1, on the
-- matchdays scored so far, as src/domain/manager-championship.ts), the number of athletes and the
-- matchdays left. Never the athletes nor the lineup.
create function private.manager_replacement_numbers(p_league uuid, p_user uuid)
returns table (rank int, members int, points int, athletes int, rounds_left int, rounds_total int)
language sql stable security definer set search_path = public as $$
  with played as (
    select m.round, m.competition_id from manager_matchdays m
    where m.league_id = p_league and not m.bonus and m.competition_id is not null
      and exists (select 1 from manager_scores s
                  where s.league_id = p_league and s.competition_id = m.competition_id)
  ), duels as (
    select f.home_id, f.away_id,
           coalesce(h.total, 0) as home_score, coalesce(a.total, 0) as away_score
    from manager_fixtures f
    join played p on p.round = f.round
    left join manager_scores h on h.league_id = f.league_id
      and h.competition_id = p.competition_id and h.user_id = f.home_id
    left join manager_scores a on a.league_id = f.league_id
      and a.competition_id = p.competition_id and a.user_id = f.away_id
    where f.league_id = p_league
  ), sides as (
    select home_id as user_id, home_score as scored, away_score as conceded from duels
    union all
    select away_id, away_score, home_score from duels
  ), totals as (
    select mm.user_id,
           (3 * count(*) filter (where s.scored > s.conceded)
              + count(*) filter (where s.scored = s.conceded))::int as points,
           count(*) filter (where s.scored > s.conceded)::int as wins,
           coalesce(sum(s.scored - s.conceded), 0)::int as difference,
           coalesce(sum(s.scored), 0)::int as scored
    from manager_members mm
    left join sides s on s.user_id = mm.user_id
    where mm.league_id = p_league
    group by mm.user_id
  ), ranked as (
    select t.user_id, t.points,
           (rank() over (order by t.points desc, t.wins desc, t.difference desc,
                                  t.scored desc))::int as rank
    from totals t
  )
  select r.rank, (select count(*)::int from manager_members where league_id = p_league),
         r.points,
         (select count(*)::int from manager_awards w
          where w.league_id = p_league and w.user_id = p_user),
         (select count(*)::int from manager_matchdays m
          where m.league_id = p_league and m.competition_id is not null
            and not exists (select 1 from manager_scores s
                            where s.league_id = p_league and s.competition_id = m.competition_id)),
         (select count(*)::int from manager_matchdays m
          where m.league_id = p_league and m.competition_id is not null)
  from ranked r where r.user_id = p_user
$$;
revoke execute on function private.manager_replacement_numbers(uuid, uuid)
  from public, anon, authenticated;

-- 4. Looks a replacement up by the start of their pseudo: 3 characters at least, 5 players at
-- most, 30 searches an hour. Blocked accounts and the player who goes are left out; a participant
-- shows as such (they cannot be invited). Pseudo and bib only: no identifier, no e-mail.
create function search_manager_replacement(p_league uuid, p_leaving uuid, p_query text)
returns table (pseudo text, bib_number int, bib_color text, member boolean)
language plpgsql security definer set search_path = public as $$
declare v_query text := btrim(coalesce(p_query, ''));
begin
  if not private.may_replace(p_league, p_leaving) then
    raise exception 'no right on this place' using errcode = '42501';
  end if;
  if char_length(v_query) < 3 or char_length(v_query) > 24 then
    return;
  end if;
  if (select count(*) from manager_replacement_searches
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then
    raise exception 'too many searches, try again later' using errcode = 'FT078';
  end if;
  insert into manager_replacement_searches (user_id) values (auth.uid());
  return query
    select p.pseudo, p.bib_number::int, p.bib_color::text,
           exists (select 1 from manager_members mm
                   where mm.league_id = p_league and mm.user_id = p.id)
    from profiles p
    where lower(p.pseudo) like
            replace(replace(replace(lower(v_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          escape '\'
      and p.blocked_at is null and p.id <> p_leaving
    order by lower(p.pseudo)
    limit 5;
end $$;
revoke execute on function search_manager_replacement(uuid, uuid, text) from public, anon;
grant execute on function search_manager_replacement(uuid, uuid, text) to authenticated;

-- 5. Invites the player of this pseudo to take p_leaving's team. Returns the invitation.
create function invite_manager_replacement(p_league uuid, p_leaving uuid, p_pseudo text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_invitee uuid;
  v_id uuid;
begin
  select * into v_league from manager_leagues where id = p_league for update;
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
  insert into manager_replacements (league_id, leaving_id, invitee_id, invited_by)
  values (p_league, p_leaving, v_invitee, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function invite_manager_replacement(uuid, uuid, text) from public, anon;
grant execute on function invite_manager_replacement(uuid, uuid, text) to authenticated;

-- 6. The player who goes, the one who invited, the creator or the admin withdraws a pending
-- invitation. Withdrawing one already answered does nothing.
create function cancel_manager_replacement(p_invitation uuid) returns void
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
  if not (auth.uid() = v_row.leaving_id or auth.uid() = v_row.invited_by
          or private.may_replace(v_row.league_id, v_row.leaving_id)) then
    raise exception 'no right on this invitation' using errcode = '42501';
  end if;
  update manager_replacements set status = 'cancelled', answered_at = now()
  where id = p_invitation;
end $$;
revoke execute on function cancel_manager_replacement(uuid) from public, anon;
grant execute on function cancel_manager_replacement(uuid) to authenticated;

-- 7. The place of p_leaving as the one who replaces them reads it, with the pending invitation.
create function manager_replacement_place(p_league uuid, p_leaving uuid)
returns table (
  league_name text, leaving_pseudo text, leaving_bib_number int, leaving_bib_color text,
  leaving_is_owner boolean, mercato_open boolean, rank int, members int, points int,
  athletes int, rounds_left int, rounds_total int, invitation_id uuid, invitee_pseudo text,
  invitee_bib_number int, invitee_bib_color text, expires_at timestamptz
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
           r.expires_at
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

-- 8. The invitations the signed-in player received and may still answer.
create function my_manager_replacement_invitations()
returns table (
  id uuid, league_id uuid, league_name text, leaving_pseudo text, leaving_bib_number int,
  leaving_bib_color text, leaving_is_owner boolean, rank int, members int, points int,
  athletes int, rounds_left int, rounds_total int, expires_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select r.id, r.league_id, l.name, p.pseudo, p.bib_number::int, p.bib_color::text,
         l.owner_id = r.leaving_id, n.rank, n.members, n.points, n.athletes, n.rounds_left,
         n.rounds_total, r.expires_at
  from manager_replacements r
  join manager_leagues l on l.id = r.league_id
  join profiles p on p.id = r.leaving_id
  cross join private.manager_replacement_numbers(r.league_id, r.leaving_id) n
  where r.invitee_id = auth.uid() and r.status = 'pending' and r.expires_at > now()
  order by r.expires_at
$$;
revoke execute on function my_manager_replacement_invitations() from public, anon;
grant execute on function my_manager_replacement_invitations() to authenticated;

-- 9. The invitee answers, once. Accepting hands the whole team over in one go.
create function answer_manager_replacement(p_invitation uuid, p_accept boolean) returns uuid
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

-- 10. « a repris l'équipe de X le … » next to a participant, for the members of the league.
create function manager_takeovers(p_league uuid)
returns table (user_id uuid, from_pseudo text, at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct on (r.invitee_id) r.invitee_id, p.pseudo, r.answered_at
  from manager_replacements r
  left join profiles p on p.id = r.leaving_id
  where r.league_id = p_league and r.status = 'accepted' and is_manager_member(p_league)
    and exists (select 1 from manager_members mm
                where mm.league_id = p_league and mm.user_id = r.invitee_id)
  order by r.invitee_id, r.answered_at desc
$$;
revoke execute on function manager_takeovers(uuid) from public, anon;
grant execute on function manager_takeovers(uuid) to authenticated;
