-- #1992: the moments of the end of the season in « Dans tout le jeu »: the podium of the season
-- and the club of the season. Once a season is over, the draw of the trophies (the back-office
-- button and the daily draw) adds up its general ranking: the first three players and the first
-- two clubs ranked on their average (#386). src/domain/game-moments.ts decides the moments, named
-- by the season, so drawing again publishes nothing more.
-- A season moment belongs to no competition. The podium is kept with the players' ids, never given
-- to a player: game_moments() gives pseudos, bibs and points, without a blocked or deleted player.
-- Error codes: 42501 not an admin; 22023 a moment that does not fit.

alter table game_moments alter column competition_id drop not null;
alter table game_moments add column season int check (season between 2000 and 2100);
alter table game_moments drop constraint game_moments_kind_check;
alter table game_moments add constraint game_moments_kind_check
  check (kind in ('season_podium', 'new_leader', 'rare_podium', 'season_club', 'club_leader',
                  'family_leader'));
alter table game_moments add constraint game_moments_season_kind_check
  check ((kind in ('season_podium', 'season_club')) = (season is not null));
alter table game_moments add constraint game_moments_competition_check
  check (kind in ('season_podium', 'season_club') or competition_id is not null);
alter table game_moments add constraint game_moments_season_club_check
  check (kind <> 'season_club' or club_id is not null);
alter table game_moments add constraint game_moments_season_podium_check
  check (kind <> 'season_podium' or jsonb_typeof(data -> 'podium') = 'array');

-- The general ranking of a season over its published competitions:
-- {podium: [{id, points, rank}] (its first three lines, R9), clubs: [{id, points, rank}] (the first
-- two clubs)}. A blocked player stays out. Admin only: the draw of the trophies publishes.
create function admin_game_season(p_season int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_season uuid[];
begin
  if not is_admin() then
    raise exception 'only an admin publishes the moments' using errcode = '42501';
  end if;
  select coalesce(array_agg(c.id), '{}') into v_season
  from competitions c
  where not c.is_draft and season_of(c.ends_on) = p_season;
  return jsonb_build_object(
    'podium', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.user_id, 'points', x.points,
                                                   'rank', x.rank) order by x.line), '[]')
      from (
        select t.user_id, t.points,
               rank() over (order by t.points desc, t.perfect_podiums desc, t.winners_found desc)
                 as rank,
               row_number() over (order by t.points desc, t.perfect_podiums desc,
                                  t.winners_found desc, t.user_id) as line
        from private.game_totals(v_season, 'infinity'::date, null) t
      ) x
      where x.line <= 3),
    'clubs', private.game_club_top(v_season, 'infinity'::date));
end $$;
revoke execute on function admin_game_season(int) from public, anon;
grant execute on function admin_game_season(int) to authenticated;

-- Publishes the moments of the end of a season: [{key, kind, day, club_id?, data}], data.podium
-- [{user_id, points, rank}] for the podium. The moments of the season it no longer finds are taken
-- out; the others are kept once, updated when they changed. Returns how many are new or changed.
create function admin_publish_season_moments(p_season int, p_moments jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_count int;
begin
  if not is_admin() then
    raise exception 'only an admin publishes the moments' using errcode = '42501';
  end if;
  if p_season is null or p_season not between 2000 and 2100
     or jsonb_typeof(p_moments) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_moments) m
                where coalesce(m ->> 'kind', '') not in ('season_podium', 'season_club')
                   or m ->> 'key' is distinct from (m ->> 'kind') || ':' || p_season) then
    raise exception 'moments that are not of this season' using errcode = '22023';
  end if;

  delete from game_moments g
  where g.season = p_season
    and g.key not in (select m ->> 'key' from jsonb_array_elements(p_moments) m);

  insert into game_moments as g (key, kind, day, season, club_id, data)
  select m ->> 'key', m ->> 'kind', (m ->> 'day')::date, p_season,
         nullif(m ->> 'club_id', '')::uuid, coalesce(m -> 'data', '{}')
  from jsonb_array_elements(p_moments) m
  on conflict (key) do update
    set day = excluded.day, club_id = excluded.club_id, data = excluded.data
    where (g.day, g.club_id, g.data) is distinct from (excluded.day, excluded.club_id, excluded.data);
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function admin_publish_season_moments(int, jsonb) from public, anon;
grant execute on function admin_publish_season_moments(int, jsonb) to authenticated;

-- As in 20261224030000_game_moments.sql, but the moments of the end of a season told on one of
-- the evenings given stay: only the draw of the trophies replaces them.
create or replace function admin_publish_game_moments(p_competition text, p_days date[], p_moments jsonb)
returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_competition uuid;
  v_count       int;
begin
  if not is_admin() then
    raise exception 'only an admin publishes the moments' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_competition;
  if v_competition is null or jsonb_typeof(p_moments) <> 'array' then
    raise exception 'no such competition, or moments that are not a list' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_moments) m
             where not ((m ->> 'day')::date = any(coalesce(p_days, '{}')))) then
    raise exception 'a moment outside the evenings given' using errcode = '22023';
  end if;

  delete from game_moments g
  where g.day = any(coalesce(p_days, '{}'))
    and g.season is null
    and (g.kind <> 'rare_podium'
         or g.event_id in (select e.id from events e where e.competition_id = v_competition))
    and g.key not in (select m ->> 'key' from jsonb_array_elements(p_moments) m);

  insert into game_moments as g (key, kind, day, competition_id, event_id, user_id,
                                 other_user_id, club_id, other_club_id, animal, data)
  select m ->> 'key', m ->> 'kind', (m ->> 'day')::date, v_competition,
         nullif(m ->> 'event_id', '')::uuid, nullif(m ->> 'user_id', '')::uuid,
         nullif(m ->> 'other_user_id', '')::uuid, nullif(m ->> 'club_id', '')::uuid,
         nullif(m ->> 'other_club_id', '')::uuid, nullif(m ->> 'animal', ''),
         coalesce(m -> 'data', '{}')
  from jsonb_array_elements(p_moments) m
  on conflict (key) do update
    set competition_id = excluded.competition_id, event_id = excluded.event_id,
        user_id = excluded.user_id, other_user_id = excluded.other_user_id,
        club_id = excluded.club_id, other_club_id = excluded.other_club_id,
        animal = excluded.animal, data = excluded.data
    where (g.competition_id, g.event_id, g.user_id, g.other_user_id, g.club_id, g.other_club_id,
           g.animal, g.data)
          is distinct from
          (excluded.competition_id, excluded.event_id, excluded.user_id, excluded.other_user_id,
           excluded.club_id, excluded.other_club_id, excluded.animal, excluded.data);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- As in 20261224030000_game_moments.sql, with the moments of the end of the season: `season`, and
-- `podium` [{pseudo, bib_number, bib_color, points, rank, is_me}] without a blocked or deleted
-- player (a podium left empty is not shown). `is_me` of the podium: the reader is on it; of the
-- club of the season: the reader plays for it.
drop function game_moments(int);
create function game_moments(p_limit int default 40)
returns table (key text, kind text, day date, competition_name text, competition_slug text,
               event_slug text, discipline text, gender text, pseudo text, bib_number int,
               bib_color text, other_pseudo text, club_name text, other_club_name text,
               animal text, data jsonb, is_me boolean, season int, podium jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.key, x.kind, x.day, x.competition_name, x.competition_slug, x.event_slug,
         x.discipline, x.gender, x.pseudo, x.bib_number, x.bib_color, x.other_pseudo, x.club_name,
         x.other_club_name, x.animal, x.data - 'podium', x.is_me, x.season, x.podium
  from (
    select g.key, g.kind, g.day, g.published_at, c.name as competition_name,
           c.slug as competition_slug, e.slug as event_slug, e.discipline,
           e.gender::text as gender, p.pseudo, p.bib_number::int as bib_number, p.bib_color,
           o.pseudo as other_pseudo, k.name as club_name, ok.name as other_club_name, g.animal,
           g.data, g.season,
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
    left join clubs k on k.id = g.club_id
    left join clubs ok on ok.id = g.other_club_id and ok.validated
    where auth.uid() is not null
      and (g.competition_id is null or not c.is_draft)
      and (g.user_id is null or p.blocked_at is null)
      and (g.club_id is null or k.validated)
  ) x
  where x.podium is null or jsonb_array_length(x.podium) > 0
  order by x.day desc, x.published_at desc, x.key
  limit least(greatest(coalesce(p_limit, 40), 1), 100)
$$;
revoke execute on function game_moments(int) from public, anon;
grant execute on function game_moments(int) to authenticated;
