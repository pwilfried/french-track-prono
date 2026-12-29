-- #2953: a Manager league no longer goes with the account of its creator. It goes to the oldest
-- participant neither suspended nor idle, or to the oldest one when there is none; alone in it, the
-- league is deleted with the account (manager_leagues.owner_id cascades). The team of the creator
-- goes with the account, as that of any participant (#2954).

-- The Manager leagues of a player about to leave, handed over.
create function private.hand_manager_leagues_over(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Two participants of a league leaving at once wait for each other: the second one then sees
  -- the league it has just been given. Participants first, then the league, as
  -- private.close_manager_rounds() does.
  perform 1 from manager_members
  where league_id in (select league_id from manager_members where user_id = p_user)
  order by league_id, user_id for update;
  -- A newcomer waits, or is seen as an heir (private.enter_manager_league).
  perform 1 from manager_leagues where owner_id = p_user order by id for update;

  update manager_leagues l set owner_id = h.user_id
  from (
    select distinct on (m.league_id) m.league_id, m.user_id
    from manager_members m join manager_leagues o on o.id = m.league_id
    where o.owner_id = p_user and m.user_id <> p_user
    order by m.league_id, private.is_suspended(m.user_id) or private.is_idle(m.user_id),
             m.joined_at, m.user_id
  ) h
  where l.id = h.league_id;
end $$;
revoke execute on function private.hand_manager_leagues_over(uuid) from public, anon, authenticated;

-- As in 20261226222673_official_league_creator.sql, with the Manager leagues.
create or replace function private.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league leagues;
  v_heir uuid;
begin
  for v_league in select * from leagues where owner_id = p_user loop
    select user_id into v_heir from league_members
    where league_id = v_league.id and user_id <> p_user
    order by joined_at, user_id limit 1;
    if v_heir is null and v_league.is_official then
      select id into v_heir from profiles
      where is_admin and id <> p_user order by created_at, id limit 1;
      if v_heir is not null then
        -- Back after an absence, as in enter_league(): the events locked meanwhile do not count.
        insert into league_member_absences (league_id, user_id, left_at, back_at)
        select league_id, user_id, left_at, now() from league_memberships
        where league_id = v_league.id and user_id = v_heir;
        insert into league_memberships (league_id, user_id) values (v_league.id, v_heir)
        on conflict (league_id, user_id) do update set left_at = null, removed = false;
      end if;
    end if;
    if v_heir is null then
      delete from leagues where id = v_league.id;
    else
      perform private.hand_league_over(v_league.id, p_user, v_heir);
    end if;
  end loop;
  perform private.hand_manager_leagues_over(p_user);
  delete from auth.users where id = p_user;
end $$;
