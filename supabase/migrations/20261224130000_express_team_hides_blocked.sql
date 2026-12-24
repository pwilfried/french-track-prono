-- #2411 (v0.66.1): a blocked player's Manager express team is read only by themselves, as their
-- predictions (20261109010000_player_moderation.sql). express_ranking already leaves them out of
-- the others' ranking; the policies read_visible on express_teams and express_picks go through
-- this function, so a league mate no longer reads their team nor their picks after the lock.
create or replace function private.express_team_visible(p_evening uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or (
    not private.is_blocked(p_user)
    and exists (select 1 from express_evenings
                where id = p_evening and lock_at is not null and lock_at <= now())
    and (exists (select 1 from league_members mine
                 join league_members theirs on theirs.league_id = mine.league_id
                 where mine.user_id = auth.uid() and theirs.user_id = p_user)
         or exists (select 1 from manager_members mine
                    join manager_members theirs on theirs.league_id = mine.league_id
                    where mine.user_id = auth.uid() and theirs.user_id = p_user)))
$$;
revoke execute on function private.express_team_visible(uuid, uuid) from public, anon;
grant execute on function private.express_team_visible(uuid, uuid) to authenticated;
