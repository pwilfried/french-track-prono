-- French Track Manager (#2627): a league in automatic mode keeps the round durations it was
-- created with, as its page tells its creator. Saving only the start of the mercato copied the
-- general rules in force again, without a word. They are copied only when the league comes back
-- from custom rounds: automaticRounds, src/domain/manager-league.ts.

-- As in 20261129110000_manager_open_ended_mercato, with the kept rounds.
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
  -- On the right of the assignments, round_mode is the mode before the save.
  update manager_leagues
  set mercato_starts_at = p_starts_at,
      round_mode = p_mode,
      rules = case
        when p_mode = 'custom' then
          jsonb_set(rules, '{rounds}', jsonb_build_object(
            'firstHours', p_first_hours, 'longRounds', 1, 'nextHours', p_next_hours))
        when round_mode = 'auto' then rules
        else jsonb_set(rules, '{rounds}', (select r.rules -> 'rounds' from manager_rules r))
      end
  where id = p_league;
end $$;
revoke execute on function set_manager_mercato(uuid, timestamptz, text, int, int) from public, anon;
grant execute on function set_manager_mercato(uuid, timestamptz, text, int, int) to authenticated;
