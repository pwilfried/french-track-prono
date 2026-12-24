-- #2041 (v0.66), Manager express: the points of each team and the ranking of the evening. Each
-- athlete of a team scores by their place in their event (event_performances): 10, 7, 5, 3, 2 and 1
-- for the first six, nothing otherwise (no result yet, DNS, DNF, DQ). An event called off scores for
-- nobody: it has no result (or, deleted, its picks go with it), while the credits spent stay those
-- of the whole team locked (express_teams.spent, computed by save_express_team from the frozen
-- prices). Computed when read: a result entered or corrected changes the ranking at once.
-- At equal points, fewer credits spent go ahead; same points and same credits: ex aequo. Same rules
-- as src/domain/manager-express-score.ts. One ranking per evening; nothing added to the general
-- ranking nor to the leagues.
--
-- Read by signed-in players only, and only once the evening is locked: before, the credits of
-- another player are not readable (the function returns no line). `p_leagues`: only the players
-- who share at least one predictions league with the caller (and the caller). A blocked player
-- stays out of the ranking of the others.
-- Error codes: 42501 not signed in; P0002 no such published evening.

create function express_ranking(p_evening uuid, p_leagues boolean default false)
returns table (user_id uuid, pseudo text, points int, spent int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_lock timestamptz;
begin
  if v_user is null then
    raise exception 'sign in to see the ranking' using errcode = '42501';
  end if;
  select e.lock_at into v_lock from express_evenings e
  where e.id = p_evening and e.published_at is not null;
  if not found then
    raise exception 'no such evening' using errcode = 'P0002';
  end if;
  if v_lock > now() then
    return;
  end if;
  return query
  select t.user_id, pr.pseudo,
         coalesce((select sum(case when ep.status = 'ok' and ep.place between 1 and 6
                                   then (array[10, 7, 5, 3, 2, 1])[ep.place] else 0 end)
                   from express_picks p
                   join event_performances ep on ep.event_id = p.event_id
                                             and ep.athlete_id = p.athlete_id
                   where p.evening_id = t.evening_id and p.user_id = t.user_id), 0)::int,
         t.spent
  from express_teams t
  join profiles pr on pr.id = t.user_id
  where t.evening_id = p_evening
    and (t.user_id = v_user or not private.is_blocked(t.user_id))
    and (not p_leagues or t.user_id = v_user
         or exists (select 1 from league_members mine
                    join league_members theirs on theirs.league_id = mine.league_id
                    where mine.user_id = v_user and theirs.user_id = t.user_id));
end $$;
revoke execute on function express_ranking(uuid, boolean) from public, anon;
grant execute on function express_ranking(uuid, boolean) to authenticated;
