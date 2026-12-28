-- #2821: « Valider mon brouillon » with a whole team timed out. Each bid read one price through
-- manager_catalogue, which computes the participation of every athlete: 16 times for 16 athletes.
-- Who is in the catalogue is now one view, read athlete by athlete without the participation:
--   manager_catalogue               the list the player reads, with marks and participation;
--   place_manager_bid, place_manager_draft (so validate_manager_draft)   the price of one athlete;
--   manager_recruiters, manager_complement_candidates, sign_manager_express_transfer
--                                   which each had their own copy of the conditions.
-- The functions are otherwise unchanged: same checks, same errors, same rights.

-- An athlete with a price, a woman or a man, whose main discipline is not a relay.
create view private.manager_catalogue_athletes as
  select a.id as athlete_id, a.manager_price as price, a.gender as sex, d.name as discipline,
         d.family
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  where a.manager_price is not null and a.kind = 'athlete' and a.gender in ('F', 'M')
    and d.family <> 'relay';
revoke all on private.manager_catalogue_athletes from public, anon, authenticated;

create or replace function public.place_manager_bid(p_league uuid, p_athlete uuid, p_amount integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_price int;
  v_budget int;
  v_others int;
begin
  perform private.lock_manager_bidder(p_league);
  select price into v_price from private.manager_catalogue_athletes where athlete_id = p_athlete;
  if v_price is null then
    raise exception 'athlete not in the catalogue' using errcode = 'P0002';
  end if;
  if exists (select 1 from manager_awards where league_id = p_league and athlete_id = p_athlete) then
    raise exception 'athlete already won' using errcode = 'FT019';
  end if;
  if p_amount is null or p_amount < v_price then
    raise exception 'a bid is at least the reference price' using errcode = 'FT017';
  end if;
  select (rules ->> 'budget')::numeric::int into v_budget from manager_leagues where id = p_league;
  select coalesce(sum(amount), 0) into v_others from manager_bids
  where league_id = p_league and user_id = auth.uid() and athlete_id <> p_athlete;
  if private.manager_spent(p_league, auth.uid()) + v_others + p_amount > v_budget then
    raise exception 'over the budget' using errcode = 'FT018';
  end if;
  insert into manager_bids (league_id, user_id, athlete_id, amount)
  values (p_league, auth.uid(), p_athlete, p_amount)
  on conflict (league_id, user_id, athlete_id)
  do update set amount = excluded.amount, bid_at = clock_timestamp();
end $function$;

create or replace function public.place_manager_draft(p_league uuid, p_athlete uuid, p_amount integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_price int;
  v_budget int;
  v_others int;
begin
  perform private.lock_manager_drafter(p_league);
  select price into v_price from private.manager_catalogue_athletes where athlete_id = p_athlete;
  if v_price is null then
    raise exception 'athlete not in the catalogue' using errcode = 'P0002';
  end if;
  if exists (select 1 from manager_awards where league_id = p_league and athlete_id = p_athlete) then
    raise exception 'athlete already won' using errcode = 'FT019';
  end if;
  if p_amount is null or p_amount < v_price then
    raise exception 'a bid is at least the reference price' using errcode = 'FT017';
  end if;
  select (rules ->> 'budget')::numeric::int into v_budget from manager_leagues where id = p_league;
  select coalesce(sum(amount), 0) into v_others from manager_drafts
  where league_id = p_league and user_id = auth.uid() and athlete_id <> p_athlete;
  if private.manager_spent(p_league, auth.uid()) + v_others + p_amount > v_budget then
    raise exception 'over the budget' using errcode = 'FT018';
  end if;
  insert into manager_drafts (league_id, user_id, athlete_id, amount)
  values (p_league, auth.uid(), p_athlete, p_amount)
  on conflict (league_id, user_id, athlete_id)
  do update set amount = excluded.amount, drafted_at = clock_timestamp();
end $function$;

create or replace function public.manager_catalogue(p_league uuid)
 RETURNS TABLE(athlete_id uuid, slug text, name text, country_code text, sex text, discipline text, family text, pb text, sb text, price integer, available boolean, races integer, scheduled integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not is_manager_member(p_league) then
    raise exception 'only a participant reads the catalogue' using errcode = '42501';
  end if;
  return query
  with part as (
    select p.athlete_id as athlete, sum(p.races)::int as races, sum(p.scheduled)::int as scheduled
    from private.athlete_participation_levels(null) p
    where p.season = (select private.reference_season())
    group by p.athlete_id
  )
  select a.id, a.slug, a.name, a.country_code::text, a.gender::text, c.discipline, c.family,
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = c.discipline and r.kind = 'pr'
            and r.surface = 'outdoor'),
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = c.discipline and r.kind = 'sb'
            and r.surface = 'outdoor'),
         c.price,
         not exists (select 1 from manager_awards w
                     where w.league_id = p_league and w.athlete_id = a.id),
         coalesce(pt.races, 0), coalesce(pt.scheduled, 0)
  from private.manager_catalogue_athletes c
  join athletes a on a.id = c.athlete_id
  left join part pt on pt.athlete = a.id
  order by a.name;
end $function$;

create or replace function private.manager_recruiters(p_league uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with league as (
    select (rules ->> 'budget')::numeric::int as budget
    from manager_leagues where id = p_league
  ), cheapest as (
    select min(a.price) as price
    from private.manager_catalogue_athletes a
    where not exists (select 1 from manager_awards w
                      where w.league_id = p_league and w.athlete_id = a.athlete_id)
  )
  select m.user_id
  from manager_members m, league l, cheapest c
  where m.league_id = p_league
    and l.budget - private.manager_spent(p_league, m.user_id) >= c.price
$function$;

create or replace function private.manager_complement_candidates(p_league uuid, p_user uuid)
 RETURNS TABLE(athlete_id uuid, price integer, sex_gap boolean, family_gap boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select a.athlete_id, a.price,
         (case a.sex when 'F' then c.women else c.men end) < c.min_per_sex,
         c.women + c.men < c.min
  from private.manager_catalogue_athletes a
  join private.manager_quota_counts(p_league, p_user) c
    on private.manager_in_family(c.family, a.family)
  where not exists (select 1 from manager_awards w
                    where w.league_id = p_league and w.athlete_id = a.athlete_id)
    and (case a.sex when 'F' then c.women else c.men end) < c.max_per_sex
$function$;

create or replace function public.sign_manager_express_transfer(p_league uuid, p_out uuid, p_in uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_rules jsonb;
  v_closed timestamptz;
  v_paid int;
  v_price int;
  v_round int;
  v_compliant boolean;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  -- A double click or a second tab waits here, then finds the card played.
  perform 1 from manager_members where league_id = p_league and user_id = v_uid for update;
  if not exists (select 1 from manager_league_jokers
                 where league_id = p_league and kind = 'express_transfer')
     or exists (select 1 from manager_express_transfers
                where league_id = p_league and user_id = v_uid) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  select rules, mercato_closed_at into v_rules, v_closed from manager_leagues where id = p_league;
  if v_closed is null or private.manager_duel_running(p_league) then
    raise exception 'no transfer now' using errcode = 'FT058';
  end if;
  select amount into v_paid from manager_awards
  where league_id = p_league and user_id = v_uid and athlete_id = p_out;
  if v_paid is null then
    raise exception 'the athlete let go is not in the team' using errcode = 'FT050';
  end if;
  select price into v_price from private.manager_catalogue_athletes where athlete_id = p_in;
  if v_price is null then
    raise exception 'the athlete signed is not in the catalogue' using errcode = 'FT050';
  end if;
  if exists (select 1 from manager_awards where league_id = p_league and athlete_id = p_in) then
    raise exception 'the athlete is not free' using errcode = 'FT060';
  end if;
  if private.manager_spent(p_league, v_uid) - v_paid + v_price
     > (v_rules ->> 'budget')::numeric::int then
    raise exception 'over the budget' using errcode = 'FT059';
  end if;

  v_compliant := private.manager_team_compliant(p_league, v_uid);
  select max(round) into v_round from manager_rounds where league_id = p_league;
  delete from manager_awards where league_id = p_league and athlete_id = p_out;
  begin
    insert into manager_awards (league_id, athlete_id, user_id, amount, round)
    values (p_league, p_in, v_uid, v_price, v_round);
  exception when unique_violation then
    -- Signed by someone else in the meantime.
    raise exception 'the athlete is not free' using errcode = 'FT060';
  end;
  -- A compliant team stays so; a team already short keeps its composition (same family and sex).
  if (v_compliant and not private.manager_team_compliant(p_league, v_uid))
     or (not v_compliant
         and (private.manager_athlete_family(p_out, p_league) is distinct from
                private.manager_athlete_family(p_in, p_league)
              or (select gender from athletes where id = p_out)
                 is distinct from (select gender from athletes where id = p_in))) then
    raise exception 'team not compliant' using errcode = 'FT053';
  end if;
  insert into manager_express_transfers (league_id, user_id, out_id, in_id, out_amount, in_amount)
  values (p_league, v_uid, p_out, p_in, v_paid, v_price);

  -- The athlete let go leaves the lineups still open, and the cards aimed at them there go back
  -- to the hand.
  update manager_lineup_entries set substitute_id = null
  where league_id = p_league and user_id = v_uid and substitute_id = p_out
    and now() < private.manager_lineup_lock(competition_id);
  delete from manager_lineup_entries
  where league_id = p_league and user_id = v_uid and athlete_id = p_out
    and now() < private.manager_lineup_lock(competition_id);
  update manager_lineups set athlete_ids = array_remove(athlete_ids, p_out)
  where league_id = p_league and user_id = v_uid and p_out = any (athlete_ids)
    and now() < private.manager_lineup_lock(competition_id);
  delete from manager_joker_plays
  where league_id = p_league and user_id = v_uid and athlete_id = p_out
    and kind in ('captain', 'extended_bench', 'personal_best')
    and now() < private.manager_lineup_lock(competition_id);
end $function$;
