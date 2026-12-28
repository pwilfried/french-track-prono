-- A Manager league is created on competitions still to come only (#2818): the first event
-- (private.manager_first_event) decides, not competitions.status, which nothing moves to
-- « finished » once a competition is played. A competition under way is out too: the season counts
-- those starting after the mercato (private.manager_season_fits). Leagues already created keep
-- theirs. Rights unchanged (create or replace keeps them).

create or replace function public.list_manager_available_competitions()
returns table(competition_id uuid, name text, first_event_at timestamptz, city text, scope text,
              venue text, level text)
language sql stable security definer set search_path to 'public'
as $function$
  select c.id, c.name, f.first_event_at, c.city, c.scope, c.venue, c.level
  from manager_competitions mc
  join competitions c on c.id = mc.competition_id
  cross join lateral (select private.manager_first_event(c.id) as first_event_at) f
  where f.first_event_at > now() and not c.is_draft
  order by f.first_event_at, c.name
$function$;

-- The creator changes the competitions of a league not launched yet: one the league already had
-- and that has started since leaves it, instead of refusing the whole choice. Any other
-- competition not available is refused (FT027), as are fewer than N − 1 left.
create or replace function public.set_manager_competitions(
  p_league uuid, p_competitions uuid[], p_players integer default null)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_league manager_leagues;
  v_players int;
  v_competitions uuid[];
begin
  v_league := private.lock_manager_creator(p_league);
  v_players := coalesce(p_players, v_league.player_target);
  perform private.check_manager_players(v_players);
  if v_players < (select count(*) from manager_members where league_id = p_league) then
    raise exception 'fewer players than already in' using errcode = 'FT025';
  end if;
  v_competitions := private.manager_chosen_competitions(
    array(select id from unnest(p_competitions) id
          where not (id = any(v_league.competition_ids)
                     and private.manager_first_event(id) <= now())),
    v_players);
  update manager_leagues set competition_ids = v_competitions, player_target = v_players
  where id = p_league;
end $function$;
