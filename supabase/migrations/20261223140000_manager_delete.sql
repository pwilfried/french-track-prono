-- #1985 (v0.63): the creator of a Manager league deletes it while its mercato is not open.
-- Everything that hangs on the league goes with it (the foreign keys cascade: participants,
-- drafts, the code with the league row); nothing of another league, nor of the general game.
-- Every other participant reads it once on the home page (club_notices, kind
-- 'manager_league_deleted', club_name = the league name). Once the mercato is open, nobody
-- deletes the league (only the admin, admin_delete_manager_league).
-- The row lock orders the deletion with a join, a launch or the opening by the job: if the
-- mercato opens first, the deletion is refused; if the deletion goes first, the launch finds
-- no league. Deleting a league that is already gone (a double tap) does nothing.
-- Error codes: 42501 not signed in or not the creator, FT015 mercato open.

alter table club_notices drop constraint club_notices_kind_check;
alter table club_notices add constraint club_notices_kind_check
  check (kind in ('validated', 'renamed', 'removed', 'merged', 'pseudo_renamed',
                  'manager_league_deleted'));

create function delete_manager_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into v_league from manager_leagues where id = p_league for update;
  if v_league.id is null then
    return;
  end if;
  if v_league.owner_id is distinct from auth.uid() then
    raise exception 'only the creator deletes the league' using errcode = '42501';
  end if;
  if v_league.mercato_opened_at is not null then
    raise exception 'mercato open' using errcode = 'FT015';
  end if;
  insert into club_notices (profile_id, kind, club_name)
  select m.user_id, 'manager_league_deleted', v_league.name
  from manager_members m
  where m.league_id = p_league and m.user_id <> v_league.owner_id;
  delete from manager_leagues where id = p_league;
end $$;
revoke execute on function delete_manager_league(uuid) from public, anon;
grant execute on function delete_manager_league(uuid) to authenticated;
