-- #2525 (adversarial check of v0.68.1, #2507): « Ma sélection » published in the same second as
-- another admin brings the championship forward. The publication read the old dates, the trigger
-- did not see a published game yet, and the lock stayed after the start of the championship.
--
-- Both now lock the competition before they read: the publication alone (`for update`), a change of
-- dates or of an event with `for key share`, the lock its foreign key already takes on an insert.
-- So a change waits for a publication and the other way round, never for another change; both take
-- the competition before the game, so they cannot wait for each other.

-- As in 20261225130000_national_team_lock_follows.sql, after the lock on the competition.
create or replace function private.follow_championship(p_competition uuid) returns void
language sql security definer set search_path = public as $$
  select 1 from competitions where id = p_competition for key share;
  update national_team_games g set lock_at = least(g.chosen_lock_at, s.start)
  from (select private.championship_start(p_competition) as start) s
  where g.competition_id = p_competition and g.published_at is not null and g.lock_at > now()
    and s.start is not null and g.lock_at <> least(g.chosen_lock_at, s.start)
$$;
revoke execute on function private.follow_championship(uuid) from public, anon, authenticated;

-- As in 20261225130000_national_team_lock_follows.sql, after the lock on the competition.
create or replace function admin_publish_national_team(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
  v_game        national_team_games;
  v_women       int;
  v_men         int;
begin
  perform 1 from competitions where id = v_competition.id for update;
  select * into v_game from national_team_games
  where competition_id = v_competition.id for update;
  if not found then
    raise exception 'no national team game to publish' using errcode = 'FT114';
  end if;
  if v_game.published_at is not null then
    raise exception 'a published national team game does not change' using errcode = 'FT113';
  end if;
  if v_game.lock_at <= now()
     or v_game.lock_at > private.championship_start(v_competition.id) then
    raise exception 'the lock must be ahead, before the championship' using errcode = 'FT115';
  end if;
  select women, men into v_women, v_men from private.french_athletes();
  if v_women + v_men < v_game.team_size then
    raise exception 'fewer French athletes than athletes to pick' using errcode = 'FT116';
  end if;
  if least(v_women, v_men) < v_game.min_per_gender then
    raise exception 'not enough French women or men' using errcode = 'FT117';
  end if;
  update national_team_games set published_at = now() where competition_id = v_competition.id;
end $$;
revoke execute on function admin_publish_national_team(text) from public, anon;
grant execute on function admin_publish_national_team(text) to authenticated;
