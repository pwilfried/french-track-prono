-- French Track Manager (#1166, decisions of the owner of 23 Nov. 2026): the mercato runs in
-- open-ended rounds until the season starts, each participant closing their own.
--   Rounds   a new round opens at the end of the previous one, with no limit (no more 3 planned
--            rounds), while at least one participant is still in the mercato.
--   Deadline the start of the season: 1 hour before the first event of the league's first
--            competition after the first round (private.manager_mercato_deadline). The last round
--            stops there even if it is not over; the close at that time completes every team.
--   Own      « J'ai fini mon mercato » (close_my_manager_mercato): a participant whose team is
--   close    compliant (private.manager_team_compliant) closes their own mercato. They bid no
--            more, their bids of the round under way are resolved at its close, and the rounds no
--            longer wait for them. A non-compliant team is refused (FT053).
--   Auto     once the bids of a round are resolved, a participant who cannot recruit any more
--   close    (private.manager_recruiters) sees their mercato close by itself; a non-compliant team
--            is completed at once, in that round, for 0 credits if need be
--            (private.settle_manager_mercato).
--   End      once every participant closed theirs, even before the deadline; otherwise at the
--            deadline. It replaces the close modes (`closeModes`: the last bidder's
--            close_manager_mercato, budgets spent, the scheduled time mercato_closes_at).
-- The leagues whose mercato is open keep their rounds; the deadline now ends them.
-- The same rules are in src/domain/manager-mercato.ts, manager-round.ts and manager-league.ts.
-- Error codes: FT052 the caller closed their mercato (no bid, no withdrawal, no round to finish),
-- FT053 the caller's team is not compliant.

alter table manager_members add column mercato_done_at timestamptz;

-- How long the first round of a league lasts (roundHours of round 1).
create function private.manager_first_round(p_rules jsonb) returns interval
language sql immutable set search_path = public as $$
  select make_interval(hours => case when (p_rules -> 'rounds' ->> 'longRounds')::int >= 1
                                     then (p_rules -> 'rounds' ->> 'firstHours')::int
                                     else (p_rules -> 'rounds' ->> 'nextHours')::int end)
$$;
revoke execute on function private.manager_first_round(jsonb) from public, anon, authenticated;

-- The deadline of the mercato of a league (mercatoDeadline): 1 hour before the first event of its
-- first competition starting at least 1 hour after the first round, from its opening (before it,
-- its start time, else now). Null without such a competition.
create function private.manager_mercato_deadline(p_league uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select min(private.manager_first_event(e.id)) - interval '1 hour'
  from manager_leagues l
  cross join lateral unnest(l.competition_ids) as e(id)
  where l.id = p_league
    and private.manager_first_event(e.id)
        >= coalesce(l.mercato_opened_at, l.mercato_starts_at, now())
           + private.manager_first_round(l.rules) + interval '1 hour'
$$;
revoke execute on function private.manager_mercato_deadline(uuid) from public, anon, authenticated;

-- As in #644, after the first round instead of 3 planned rounds: a mercato lasts at least its
-- first round, and at most until the season starts.
create or replace function private.manager_season_fits(p_league uuid, p_at timestamptz)
returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(*) from unnest(l.competition_ids) as e(id)
          where private.manager_first_event(e.id)
                >= p_at + private.manager_first_round(l.rules) + interval '1 hour')
         >= 2 * (l.player_target - 1)
  from manager_leagues l
  where l.id = p_league
$$;

-- As in #1084, with no limit on the rounds; the round under way stops at the deadline.
create or replace function private.manager_open_round(p_league uuid)
returns table (round int, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.n,
         least(l.mercato_opened_at - l.mercato_advance + make_interval(hours =>
                 case when c.n <= h.long then c.n * h.first
                      else h.long * h.first + (c.n - h.long) * h.next end),
               private.manager_mercato_deadline(l.id))
  from manager_leagues l
  cross join lateral (select coalesce(max(r.round), 0) + 1 as n
                      from manager_rounds r where r.league_id = l.id) c
  cross join lateral (select (l.rules -> 'rounds' ->> 'firstHours')::int as first,
                             (l.rules -> 'rounds' ->> 'longRounds')::int as long,
                             (l.rules -> 'rounds' ->> 'nextHours')::int as next) h
  where l.id = p_league and l.mercato_opened_at is not null and l.mercato_closed_at is null
$$;

-- True when a participant's team is compliant (isCompliantTeam): at the minimum size, and every
-- family within its quotas, with the athletes won only.
create function private.manager_team_compliant(p_league uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(*) from private.manager_team(p_league, p_user) t
          where private.manager_family(t.family) is not null)
         >= coalesce((l.rules ->> 'minTeamSize')::numeric::int, 0)
     and not exists (select 1 from private.manager_quota_counts(p_league, p_user) c
                     where c.women + c.men < c.min
                        or least(c.women, c.men) < c.min_per_sex
                        or greatest(c.women, c.men) > c.max_per_sex)
  from manager_leagues l
  where l.id = p_league
$$;
revoke execute on function private.manager_team_compliant(uuid, uuid)
  from public, anon, authenticated;

-- As in #1165, for some participants only (p_users, all of them when null) and into round p_round
-- when given (a team completed during the mercato takes its athletes in the round just closed);
-- without it, the athletes given make a new last round.
drop function private.complete_manager_teams(uuid);
create function private.complete_manager_teams(p_league uuid, p_users uuid[] default null,
                                               p_round int default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_round int := p_round;
  v_user uuid;
  v_athlete uuid;
  v_amount int;
  v_draw double precision;
  v_given boolean;
begin
  loop
    v_given := false;
    for v_user in
      select user_id from manager_members
      where league_id = p_league and (p_users is null or user_id = any(p_users))
      order by user_id
    loop
      v_draw := random();
      select p.athlete_id, p.amount into v_athlete, v_amount
      from private.manager_complement_pick(p_league, v_user, v_draw) p;
      continue when not found;
      if v_round is null then
        v_round := coalesce((select max(round) from manager_rounds where league_id = p_league), 0)
                   + 1;
        insert into manager_rounds (league_id, round, ends_at) values (p_league, v_round, now());
      end if;
      insert into manager_awards (league_id, athlete_id, user_id, amount, round)
      values (p_league, v_athlete, v_user, v_amount, v_round);
      v_given := true;
    end loop;
    exit when not v_given;
  end loop;
end $$;
revoke execute on function private.complete_manager_teams(uuid, uuid[], int)
  from public, anon, authenticated;

-- As in #425: the bids under way are resolved as a last round, the teams completed and checked,
-- the league closed. With p_last (the last participant closed their mercato), the open round
-- closes even without a bid: its reveal announces the end of the mercato (#1093). The caller locks
-- the participants.
drop function private.finish_manager_mercato(uuid);
create function private.finish_manager_mercato(p_league uuid, p_last boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_last or exists (select 1 from manager_bids where league_id = p_league) then
    perform private.award_manager_round(p_league,
      (select round from private.manager_open_round(p_league)), now());
  end if;
  perform private.complete_manager_teams(p_league);
  perform private.check_manager_teams(p_league);
  update manager_leagues set mercato_closed_at = now() where id = p_league;
end $$;
revoke execute on function private.finish_manager_mercato(uuid, boolean)
  from public, anon, authenticated;

-- Once the bids of a round are resolved (autoClosures, mercatoEnd): the mercato of each
-- participant still in it who cannot recruit any more closes by itself, a non-compliant team
-- being completed at once in the round just closed; then, once every participant closed theirs,
-- the mercato ends. The caller locks the participants.
create function private.settle_manager_mercato(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_stuck uuid[];
  v_short uuid[];
begin
  select array_agg(m.user_id order by m.user_id) into v_stuck
  from manager_members m
  where m.league_id = p_league and m.mercato_done_at is null
    and m.user_id not in (select r from private.manager_recruiters(p_league) r);
  if v_stuck is not null then
    select array_agg(u order by u) into v_short
    from unnest(v_stuck) u
    where not private.manager_team_compliant(p_league, u);
    update manager_members set mercato_done_at = now()
    where league_id = p_league and user_id = any(v_stuck);
    if v_short is not null then
      perform private.complete_manager_teams(p_league, v_short,
        (select max(round) from manager_rounds where league_id = p_league));
    end if;
  end if;
  if not exists (select 1 from manager_members
                 where league_id = p_league and mercato_done_at is null) then
    perform private.finish_manager_mercato(p_league);
  end if;
end $$;
revoke execute on function private.settle_manager_mercato(uuid) from public, anon, authenticated;

-- As in #424, each closed round followed by its settling; the round that stops at the deadline
-- is the last one. The caller locks the participants.
create or replace function private.close_league_rounds(p_league uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_round int;
  v_ends timestamptz;
  v_closed int := 0;
  v_deadline timestamptz := private.manager_mercato_deadline(p_league);
begin
  loop
    select o.round, o.ends_at into v_round, v_ends from private.manager_open_round(p_league) o;
    exit when v_ends is null or v_ends > now();
    perform private.award_manager_round(p_league, v_round, v_ends);
    v_closed := v_closed + 1;
    perform private.settle_manager_mercato(p_league);
    exit when v_ends >= v_deadline;
  end loop;
  return v_closed;
end $$;

-- As in #1158, ending the mercatos whose deadline is reached; the others end once every
-- participant closed theirs. Returns how many rounds it closed.
create or replace function private.close_manager_rounds() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_closed int := 0;
begin
  perform private.open_manager_mercatos();
  for v_league in
    select * from manager_leagues
    where mercato_opened_at <= now() and mercato_closed_at is null
    order by id
  loop
    perform 1 from manager_members where league_id = v_league.id order by user_id for update;
    v_closed := v_closed + private.close_league_rounds(v_league.id);
    if exists (select 1 from manager_leagues where id = v_league.id and mercato_closed_at is null)
       and private.manager_mercato_deadline(v_league.id) <= now() then
      perform private.finish_manager_mercato(v_league.id);
    end if;
  end loop;
  return v_closed;
end $$;

-- As in #1084; no bid nor withdrawal once the round is due (its end or the deadline, FT020), from
-- a participant who finished the round (FT044) or closed their mercato (FT052).
create or replace function private.lock_manager_bidder(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_member manager_members;
begin
  select * into v_member from manager_members
  where league_id = p_league and user_id = auth.uid() for update;
  if not found then
    raise exception 'only a participant bids' using errcode = '42501';
  end if;
  select * into v_league from manager_leagues where id = p_league;
  if v_league.mercato_opened_at is null or v_league.mercato_opened_at > now()
     or v_league.mercato_closed_at is not null then
    raise exception 'mercato not open' using errcode = 'FT016';
  end if;
  if (select ends_at <= now() from private.manager_open_round(p_league)) then
    raise exception 'round closing' using errcode = 'FT020';
  end if;
  if v_member.mercato_done_at is not null then
    raise exception 'mercato done' using errcode = 'FT052';
  end if;
  if private.manager_round_finished(p_league, auth.uid()) then
    raise exception 'round finished' using errcode = 'FT044';
  end if;
end $$;

-- Locks every participant of a league whose mercato is open and its round not due, for the
-- caller, a participant; returns the open round.
create function private.lock_manager_finisher(p_league uuid)
returns table (round int, ends_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  if not is_manager_member(p_league) then
    raise exception 'only a participant finishes' using errcode = '42501';
  end if;
  perform 1 from manager_members where league_id = p_league order by user_id for update;
  select * into v_league from manager_leagues where id = p_league;
  if v_league.mercato_opened_at is null or v_league.mercato_opened_at > now()
     or v_league.mercato_closed_at is not null then
    raise exception 'mercato not open' using errcode = 'FT016';
  end if;
  if (select o.ends_at <= now() from private.manager_open_round(p_league) o) then
    raise exception 'round closing' using errcode = 'FT020';
  end if;
  if exists (select 1 from manager_members where league_id = p_league and user_id = auth.uid()
                                                and mercato_done_at is not null) then
    raise exception 'mercato done' using errcode = 'FT052';
  end if;
  return query select o.round, o.ends_at from private.manager_open_round(p_league) o;
end $$;
revoke execute on function private.lock_manager_finisher(uuid) from public, anon, authenticated;

-- After a participant finished the round or closed their mercato (everyoneFinished, mercatoEnd):
-- once every participant closed theirs, the mercato ends now; else once each one still in it
-- finished the round, the round closes now, as the job would at its end, and is settled. The
-- caller locks the participants.
create function private.advance_manager_mercato(p_league uuid, p_round int, p_ends timestamptz)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from manager_members
                 where league_id = p_league and mercato_done_at is null) then
    perform private.finish_manager_mercato(p_league, true);
    return;
  end if;
  if exists (select 1 from manager_members m
             where m.league_id = p_league and m.mercato_done_at is null
               and not exists (select 1 from manager_round_done d
                               where d.league_id = p_league and d.round = p_round
                                 and d.user_id = m.user_id)) then
    return;
  end if;
  update manager_leagues set mercato_advance = mercato_advance + (p_ends - now())
  where id = p_league;
  perform private.award_manager_round(p_league, p_round, now());
  perform private.settle_manager_mercato(p_league);
end $$;
revoke execute on function private.advance_manager_mercato(uuid, int, timestamptz)
  from public, anon, authenticated;

-- As in #1084: the caller finished the open round; once every participant still in the mercato
-- did, the round closes now. Saying it twice changes nothing.
create or replace function finish_manager_round(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_round int;
  v_ends timestamptz;
begin
  select o.round, o.ends_at into v_round, v_ends from private.lock_manager_finisher(p_league) o;
  insert into manager_round_done (league_id, round, user_id)
  values (p_league, v_round, auth.uid())
  on conflict do nothing;
  perform private.advance_manager_mercato(p_league, v_round, v_ends);
end $$;

-- « J'ai fini mon mercato »: the caller, whose team is compliant, closes their own mercato. Their
-- bids of the round under way are resolved at its close; the round no longer waits for them; the
-- last participant to close theirs ends the mercato.
create function close_my_manager_mercato(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_round int;
  v_ends timestamptz;
begin
  select o.round, o.ends_at into v_round, v_ends from private.lock_manager_finisher(p_league) o;
  if not private.manager_team_compliant(p_league, auth.uid()) then
    raise exception 'team not compliant' using errcode = 'FT053';
  end if;
  update manager_members set mercato_done_at = now()
  where league_id = p_league and user_id = auth.uid();
  perform private.advance_manager_mercato(p_league, v_round, v_ends);
end $$;
revoke execute on function close_my_manager_mercato(uuid) from public, anon;
grant execute on function close_my_manager_mercato(uuid) to authenticated;

-- The last bidder's close, the close modes and the scheduled time give way to the rules above.
drop function close_manager_mercato(uuid);
drop function can_close_manager_mercato(uuid);
drop function private.manager_close_allowed(uuid, text);
alter table manager_leagues drop column mercato_closes_at;

-- As in #1084: the open round, whether the caller finished it, how many participants still in the
-- mercato did, how many closed their own (`closed`), how many there are, and whether the caller
-- closed theirs (`mercato_done`).
drop function manager_round_progress(uuid);
create function manager_round_progress(p_league uuid)
returns table (round int, ends_at timestamptz, done boolean, finished int, closed int,
               members int, mercato_done boolean)
language sql stable security definer set search_path = public as $$
  select o.round, o.ends_at,
         exists (select 1 from manager_round_done d
                 where d.league_id = p_league and d.round = o.round and d.user_id = auth.uid()),
         (select count(*)::int from manager_round_done d
          join manager_members m on m.league_id = d.league_id and m.user_id = d.user_id
          where d.league_id = p_league and d.round = o.round and m.mercato_done_at is null),
         (select count(*)::int from manager_members m
          where m.league_id = p_league and m.mercato_done_at is not null),
         (select count(*)::int from manager_members m where m.league_id = p_league),
         exists (select 1 from manager_members m
                 where m.league_id = p_league and m.user_id = auth.uid()
                   and m.mercato_done_at is not null)
  from private.manager_open_round(p_league) o
  where is_manager_member(p_league)
    and exists (select 1 from manager_leagues l
                where l.id = p_league and l.mercato_opened_at <= now())
$$;
revoke execute on function manager_round_progress(uuid) from public, anon;
grant execute on function manager_round_progress(uuid) to authenticated;

-- As in #1084; the « mercato_round » reminder no longer goes to a participant who closed their
-- mercato.
create or replace function private.manager_reminder_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select c.user_id, c.kind, c.evening, c.ref, c.payload
  from private.manager_reminder_candidates(p_now) c
  where not (c.kind = 'mercato_round'
             and (exists (select 1 from manager_round_done d
                          where d.league_id = (c.payload ->> 'league_id')::uuid
                            and d.round = (c.payload ->> 'round')::int
                            and d.user_id = c.user_id)
                  or exists (select 1 from manager_members m
                             where m.league_id = (c.payload ->> 'league_id')::uuid
                               and m.user_id = c.user_id and m.mercato_done_at is not null)))
$$;

-- As in #644, the creator may also choose rounds of 6 hours (#1166).
create or replace function set_manager_mercato(
  p_league uuid, p_starts_at timestamptz, p_mode text,
  p_first_hours int default null, p_next_hours int default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.lock_manager_creator(p_league);
  if p_mode is null or p_mode not in ('auto', 'custom')
     or (p_mode = 'custom' and (p_first_hours is null or p_first_hours not in (6, 12, 24, 48, 72)
                                or p_next_hours is null
                                or p_next_hours not in (6, 12, 24, 48, 72)))
  then
    raise exception 'rounds refused' using errcode = '22023';
  end if;
  update manager_leagues
  set mercato_starts_at = p_starts_at,
      round_mode = p_mode,
      rules = jsonb_set(rules, '{rounds}',
        case when p_mode = 'auto' then (select r.rules -> 'rounds' from manager_rules r)
             else jsonb_build_object('firstHours', p_first_hours, 'longRounds', 1,
                                     'nextHours', p_next_hours) end)
  where id = p_league;
end $$;

-- The rules no longer hold the close modes.
update manager_rules set rules = rules - 'closeModes';
update manager_leagues set rules = rules - 'closeModes';
