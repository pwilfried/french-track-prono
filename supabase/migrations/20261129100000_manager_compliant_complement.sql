-- French Track Manager (#1165, decision of the owner of 23 Nov. 2026): the complement at the close
-- of the mercato makes every team compliant, not only as big as the minimum. It fills the most
-- urgent gap first: an athlete of a sex under `minPerSex` in a family, then of a family under
-- `min`, then only the minimum size (`minTeamSize`). For the quotas, the draw keeps enough credits
-- for the athletes still missing (at the price of the cheapest free athlete that fits); when it
-- cannot, it takes the cheapest of those who fill the gap, for 0 credits if even they cost more
-- than the credits left. For the size, only athletes the credits pay. Same rule as complementPick
-- and completeTeams in src/domain/manager-mercato.ts.

-- An athlete given by the complement may cost nothing.
alter table manager_awards drop constraint manager_awards_amount_check;
alter table manager_awards add constraint manager_awards_amount_check check (amount >= 0);

-- Per family of the quotas of a league: its minimums and maximum, and the women and men of a
-- participant's team in it.
create function private.manager_quota_counts(p_league uuid, p_user uuid)
returns table (family text, min int, min_per_sex int, max_per_sex int, women int, men int)
language sql stable security definer set search_path = public as $$
  select q ->> 'family', (q ->> 'min')::numeric::int, (q ->> 'minPerSex')::numeric::int,
         (q ->> 'maxPerSex')::numeric::int,
         (count(t.athlete_id) filter (where t.sex = 'F'))::int,
         (count(t.athlete_id) filter (where t.sex = 'M'))::int
  from manager_leagues l
  cross join jsonb_array_elements(l.rules -> 'quotas') q
  left join private.manager_team(p_league, p_user) t
    on private.manager_family(t.family) = q ->> 'family'
  where l.id = p_league
  group by 1, 2, 3, 4
$$;
revoke execute on function private.manager_quota_counts(uuid, uuid)
  from public, anon, authenticated;

-- The free athletes of the catalogue that fit a participant's quotas (their sex under
-- `maxPerSex` in their family), with their price and the gap they fill: their sex under
-- `minPerSex`, their family under `min`. Credits and size are the pick's business.
drop function private.manager_complement_candidates(uuid, uuid);
create function private.manager_complement_candidates(p_league uuid, p_user uuid)
returns table (athlete_id uuid, price int, sex_gap boolean, family_gap boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.manager_price,
         (case a.gender when 'F' then c.women else c.men end) < c.min_per_sex,
         c.women + c.men < c.min
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  join private.manager_quota_counts(p_league, p_user) c
    on c.family = private.manager_family(d.family)
  where a.manager_price is not null and a.kind = 'athlete' and a.gender in ('F', 'M')
    and not exists (select 1 from manager_awards w
                    where w.league_id = p_league and w.athlete_id = a.id)
    and (case a.gender when 'F' then c.women else c.men end) < c.max_per_sex
$$;
revoke execute on function private.manager_complement_candidates(uuid, uuid)
  from public, anon, authenticated;

-- The next athlete the complement gives a participant, drawn with p_draw (in [0, 1)) over the
-- athletes of the pool sorted by id, and what they cost; no row when the team takes nobody
-- (complementPick).
create function private.manager_complement_pick(p_league uuid, p_user uuid,
                                                p_draw double precision)
returns table (athlete_id uuid, amount int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_left int;
  v_min_size int;
  v_size int;
  v_missing int;
  v_cheapest int;
  v_gap text;
begin
  select (rules ->> 'budget')::numeric::int - private.manager_spent(p_league, p_user),
         (rules ->> 'minTeamSize')::numeric::int
  into v_left, v_min_size
  from manager_leagues where id = p_league;
  select count(*) into v_size from private.manager_team(p_league, p_user);
  select coalesce(sum(greatest(0, c.min - c.women - c.men,
                               greatest(0, c.min_per_sex - c.women)
                               + greatest(0, c.min_per_sex - c.men))), 0)
  into v_missing
  from private.manager_quota_counts(p_league, p_user) c;
  select min(c.price) into v_cheapest
  from private.manager_complement_candidates(p_league, p_user) c;
  if v_cheapest is null then
    return;
  end if;

  v_gap := case
    when exists (select 1 from private.manager_complement_candidates(p_league, p_user) c
                 where c.sex_gap) then 'sex'
    when exists (select 1 from private.manager_complement_candidates(p_league, p_user) c
                 where c.family_gap) then 'family'
  end;

  if v_gap is null then
    if v_min_size is null or v_size >= v_min_size then
      return;
    end if;
    return query
    select r.athlete_id, r.price
    from (select c.athlete_id, c.price, row_number() over (order by c.athlete_id) as n,
                 count(*) over () as total
          from private.manager_complement_candidates(p_league, p_user) c
          where c.price <= v_left) r
    where r.n = 1 + floor(p_draw * r.total)::int;
    return;
  end if;

  return query
  with pool as (
    select c.athlete_id, c.price
    from private.manager_complement_candidates(p_league, p_user) c
    where case v_gap when 'sex' then c.sex_gap else c.family_gap end
  ), comfortable as (
    select * from pool p where p.price <= v_left - (v_missing - 1) * v_cheapest
  ), chosen as (
    select * from comfortable
    union all
    select * from pool p
    where not exists (select 1 from comfortable)
      and p.price = (select min(x.price) from pool x)
  ), ranked as (
    select ch.athlete_id, ch.price, row_number() over (order by ch.athlete_id) as n,
           count(*) over () as total
    from chosen ch
  )
  select r.athlete_id, case when r.price <= v_left then r.price else 0 end
  from ranked r
  where r.n = 1 + floor(p_draw * r.total)::int;
end $$;
revoke execute on function private.manager_complement_pick(uuid, uuid, double precision)
  from public, anon, authenticated;

-- As in #425; each pick is the one of private.manager_complement_pick(), at its amount.
create or replace function private.complete_manager_teams(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_round int;
  v_user uuid;
  v_athlete uuid;
  v_amount int;
  v_draw double precision;
  v_given boolean;
begin
  loop
    v_given := false;
    for v_user in
      select user_id from manager_members where league_id = p_league order by user_id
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
