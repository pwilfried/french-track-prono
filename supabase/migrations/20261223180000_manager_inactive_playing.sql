-- #2277 (break check v0.63.1, #2264): private.manager_inactive still counted two players who play
-- as inactive, so the creator could hand their team to an accomplice:
--  - a lineup the player validated for a matchday not locked yet did not count once 2 matchdays
--    were played: a player who validated the next lineup stayed inactive until it locked;
--  - before 2 matchdays, a bid lost at a closed round left manager_bids for manager_round_bids:
--    outbidding a player made them inactive.
-- Now a lineup validated by the player (carried_from is null) for a matchday of the league not
-- locked yet makes them active, and before 2 matchdays a bid of a closed round counts as a bid.
create or replace function private.manager_inactive(p_league uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with played as (
    select d.competition_id
    from (select distinct m.competition_id from manager_matchdays m
          where m.league_id = p_league and m.competition_id is not null
            and private.manager_lineup_lock(m.competition_id) <= now()) d
    order by private.manager_lineup_lock(d.competition_id) desc
    limit private.manager_inactive_matchdays()
  )
  select
    -- A lineup validated for a matchday to come: the player plays.
    not exists (select 1 from manager_lineups l
                join manager_matchdays m on m.league_id = l.league_id
                                        and m.competition_id = l.competition_id
                where l.league_id = p_league and l.user_id = p_user
                  and l.carried_from is null
                  and private.manager_lineup_lock(l.competition_id) > now())
    and case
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
        -- A bid of a closed round, won or lost.
        and not exists (select 1 from manager_round_bids b
                        where b.league_id = p_league and b.user_id = p_user)
        -- An athlete given at no cost (#1029, amount 0) was not bid on.
        and not exists (select 1 from manager_awards w
                        where w.league_id = p_league and w.user_id = p_user and w.amount > 0)
    end
$$;
revoke execute on function private.manager_inactive(uuid, uuid) from public, anon, authenticated;
