-- #2349: a player who withdraws from the ranking of a family (player_details.family_ranking) is no
-- longer named in its big moments: the n° 1 of the family who withdrew takes the moment away, a
-- runner-up who withdrew is not named, nor their points (as a blocked runner-up). The other
-- moments do not change. Otherwise as in 20261224040000_season_game_moments.sql.
drop function game_moments(int);
create function game_moments(p_limit int default 40)
returns table (key text, kind text, day date, competition_name text, competition_slug text,
               event_slug text, discipline text, gender text, pseudo text, bib_number int,
               bib_color text, other_pseudo text, club_name text, other_club_name text,
               animal text, data jsonb, is_me boolean, season int, podium jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.key, x.kind, x.day, x.competition_name, x.competition_slug, x.event_slug,
         x.discipline, x.gender, x.pseudo, x.bib_number, x.bib_color, x.other_pseudo, x.club_name,
         x.other_club_name, x.animal,
         case when x.other_hidden then x.data - 'podium' - 'other_points' else x.data - 'podium' end, x.is_me, x.season, x.podium
  from (
    select g.key, g.kind, g.day, g.published_at, c.name as competition_name,
           c.slug as competition_slug, e.slug as event_slug, e.discipline,
           e.gender::text as gender, p.pseudo, p.bib_number::int as bib_number, p.bib_color,
           o.pseudo as other_pseudo, k.name as club_name, ok.name as other_club_name, g.animal,
           g.data, g.season,
           (g.other_user_id is not null and o.id is null)
             or (g.other_club_id is not null and ok.id is null) as other_hidden,
           case g.kind
             when 'club_leader' then exists (select 1 from profiles me
                                             where me.id = auth.uid() and me.club_id = g.club_id)
             when 'season_club' then exists (select 1 from profiles me
                                             where me.id = auth.uid() and me.club_id = g.club_id)
             when 'season_podium' then exists (
               select 1 from jsonb_array_elements(g.data -> 'podium') s
               where s ->> 'user_id' = auth.uid()::text)
             when 'rare_podium' then exists (
               select 1 from score_events s
               where s.user_id = auth.uid() and s.event_id = g.event_id
                 and s.source = 'prediction'
                 and s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]')
             else coalesce(g.user_id = auth.uid(), false)
           end as is_me,
           case when g.kind = 'season_podium' then (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'pseudo', pp.pseudo, 'bib_number', pp.bib_number, 'bib_color', pp.bib_color,
                      'points', (s.step ->> 'points')::numeric, 'rank', (s.step ->> 'rank')::int,
                      'is_me', pp.id = auth.uid()) order by s.ord), '[]')
             from jsonb_array_elements(g.data -> 'podium') with ordinality as s(step, ord)
             join profiles pp on pp.id = (s.step ->> 'user_id')::uuid and pp.blocked_at is null)
           end as podium
    from game_moments g
    left join competitions c on c.id = g.competition_id
    left join events e on e.id = g.event_id
    left join profiles p on p.id = g.user_id
    left join profiles o on o.id = g.other_user_id and o.blocked_at is null
      and (g.kind <> 'family_leader'
           or exists (select 1 from private.family_ranking_animals() a
                      where a.profile_id = o.id and a.animal = g.animal))
    left join clubs k on k.id = g.club_id
    left join clubs ok on ok.id = g.other_club_id and ok.validated
    where auth.uid() is not null
      and (g.competition_id is null or not c.is_draft)
      and (g.user_id is null or p.blocked_at is null)
      and (g.kind <> 'family_leader'
           or exists (select 1 from private.family_ranking_animals() a
                      where a.profile_id = g.user_id and a.animal = g.animal))
      and (g.club_id is null or k.validated)
  ) x
  where x.podium is null or jsonb_array_length(x.podium) > 0
  order by x.day desc, x.published_at desc, x.key
  limit least(greatest(coalesce(p_limit, 40), 1), 100)
$$;
revoke execute on function game_moments(int) from public, anon;
grant execute on function game_moments(int) to authenticated;
