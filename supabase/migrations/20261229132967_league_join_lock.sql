-- Players who entered a prediction league at the very same moment each counted the members before
-- the others were in: a private league with 49 members ended up with 52 (#2967). enter_league() now
-- locks the league before it counts, as private.enter_manager_league() does. « No key update »:
-- the entries wait for one another, not the writes that only refer to the league.
create or replace function enter_league(p_league uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league leagues;
  v_left timestamptz;
begin
  select * into v_league from leagues where id = p_league for no key update;
  if exists (select 1 from league_members where league_id = p_league and user_id = auth.uid()) then
    return p_league;
  end if;
  if not v_league.is_official then
    if not private.league_has_event_to_predict(p_league) then
      raise exception 'nothing left to predict' using errcode = 'FT032';
    end if;
    if (select count(*) from league_members where league_id = p_league)
       >= (case when v_league.is_public then 200 else 50 end) then
      raise exception 'league full' using errcode = '54000';
    end if;
  end if;
  select left_at into v_left from league_memberships
  where league_id = p_league and user_id = auth.uid();
  if v_left is null then
    insert into league_members (league_id, user_id) values (p_league, auth.uid());
  else
    insert into league_member_absences (league_id, user_id, left_at, back_at)
    values (p_league, auth.uid(), v_left, now());
    update league_memberships set left_at = null, removed = false
    where league_id = p_league and user_id = auth.uid();
  end if;
  return p_league;
end $$;
revoke execute on function enter_league(uuid) from public, anon, authenticated;
