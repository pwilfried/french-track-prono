-- #1983 (v0.63): a participant leaves a Manager league while its mercato is not open. Their row
-- goes, with what hangs on it (drafts of bids, cascade): the place frees up, and they come back
-- the way a newcomer does (the code, or one tap if public) while a place is left and the mercato
-- is not open (private.enter_manager_league). Once the mercato is open they get replaced (#1984);
-- the creator does not leave, they delete the league before the mercato (#1985).
-- Leaving a league one is not in (twice, a double tap) does nothing.
-- Error codes: 42501 not signed in, 2BP01 the creator, FT015 mercato open.

create function leave_manager_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  -- The row lock orders a departure with a join, a launch or the opening by the job.
  select * into v_league from manager_leagues where id = p_league for update;
  if v_league.id is null
     or not exists (select 1 from manager_members where league_id = p_league
                    and user_id = auth.uid()) then
    return;
  end if;
  if v_league.owner_id = auth.uid() then
    raise exception 'the creator deletes the league instead' using errcode = '2BP01';
  end if;
  if v_league.mercato_opened_at is not null then
    raise exception 'mercato open' using errcode = 'FT015';
  end if;
  delete from manager_members where league_id = p_league and user_id = auth.uid();
end $$;
revoke execute on function leave_manager_league(uuid) from public, anon;
grant execute on function leave_manager_league(uuid) to authenticated;
