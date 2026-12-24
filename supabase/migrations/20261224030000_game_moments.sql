-- #1992: the big moments of the whole game, shown to every signed-in player in « Ma communauté »
-- (section « Dans tout le jeu »), with a league or without. Once the points of a final are
-- computed, the database adds up each evening of its competition (a competition day, Paris time):
-- the first two of the general ranking of the season, of each family of the band and of the club
-- ranking at the end of the evening before and at the end of this one, and the perfect podiums of
-- its finals. src/domain/game-moments.ts decides the moments; the admin's computation publishes
-- them. No text is stored: src/app/messages.fr.ts writes the sentences.
--
-- A new n° 1 is named by its evening (and family): an evening tells one at most, the one at its
-- end. Each computation replaces the n° 1 moments of the evenings it adds up, so a place that
-- changes several times in an evening ends as one moment; a rare podium is named by its final.
-- Running the computation again changes nothing.
-- What a player reads is what the public ranking already shows: pseudo, bib, points. Never an id
-- (a final by its slug, the address of its page), never an e-mail, never a prediction.
-- A blocked or deleted player disappears from the moments already published.
-- Error codes: 42501 not an admin; 22023 a moment that does not fit.

create table game_moments (
  id             uuid primary key default gen_random_uuid(),
  -- Names the fact: new_leader:<day>, family_leader:<animal>:<day>, club_leader:<day>,
  -- rare_podium:<event>.
  key            text not null unique check (length(key) between 1 and 200),
  kind           text not null check (kind in ('new_leader', 'rare_podium', 'club_leader',
                                                'family_leader')),
  day            date not null,
  competition_id uuid not null references competitions(id) on delete cascade,
  event_id       uuid references events(id) on delete cascade,
  user_id        uuid references profiles(id) on delete cascade,
  other_user_id  uuid references profiles(id) on delete set null,
  club_id        uuid references clubs(id) on delete cascade,
  other_club_id  uuid references clubs(id) on delete set null,
  animal         text check (animal in ('lievre', 'guepard', 'impala', 'kangourou', 'chat', 'ours',
                                        'renard')),
  -- The figures only: points, other_points, finders, predictions.
  data           jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  published_at   timestamptz not null default now(),
  check (kind <> 'rare_podium' or event_id is not null),
  check (kind not in ('new_leader', 'family_leader') or user_id is not null),
  check (kind <> 'family_leader' or animal is not null),
  check (kind <> 'club_leader' or club_id is not null)
);
create index on game_moments (day desc, published_at desc);

-- Nobody reads the table: the players read game_moments() below, which never gives an id.
alter table game_moments enable row level security;
revoke all on game_moments from anon, authenticated;

-- The evening of a final: its competition day, Paris time, starting at 6 am (a session overseas
-- ending at 2 am stays « ce soir »), as competitionDay in src/domain/competition.ts.
create function private.game_day(p_starts_at timestamptz) returns date
language sql immutable set search_path = public, pg_temp as $$
  select ((p_starts_at at time zone 'Europe/Paris') - interval '6 hours')::date
$$;
revoke execute on function private.game_day(timestamptz) from public, anon, authenticated;

-- The totals of each player over the finals of the competitions given up to the evening p_until
-- (R9: points, then perfect podiums, then winners found), the players of a family of the band who
-- agreed only when p_family is given. A blocked player stays out, whoever reads.
create function private.game_totals(p_competitions uuid[], p_until date, p_family text)
returns table (user_id uuid, points int, perfect_podiums int, winners_found int)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.user_id, sum(s.points)::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
  from score_events s
  join events e on e.id = s.event_id
  join profiles p on p.id = s.user_id
  where s.competition_id = any(p_competitions)
    and private.game_day(e.starts_at) <= p_until
    and p.blocked_at is null
    and (p_family is null
         or s.user_id in (select a.profile_id from private.family_ranking_animals() a
                          where a.animal = p_family))
  group by s.user_id
$$;
revoke execute on function private.game_totals(uuid[], date, text) from public, anon, authenticated;

-- The first two players of a ranking up to an evening: [{id, points, rank}], in its order.
create function private.game_top(p_competitions uuid[], p_until date, p_family text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.user_id, 'points', x.points,
                                               'rank', x.rank) order by x.line), '[]')
  from (
    select t.user_id, t.points,
           rank() over (order by t.points desc, t.perfect_podiums desc, t.winners_found desc)
             as rank,
           row_number() over (order by t.points desc, t.perfect_podiums desc,
                              t.winners_found desc, t.user_id) as line
    from private.game_totals(p_competitions, p_until, p_family) t
  ) x
  where x.line <= 2
$$;
revoke execute on function private.game_top(uuid[], date, text) from public, anon, authenticated;

-- The first two clubs of the club ranking up to an evening (#386: average points of their players,
-- one decimal, the minimum of players of club_ranking_settings): [{id, points, rank}].
create function private.game_club_top(p_competitions uuid[], p_until date)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with clubs_ as (
    select c.id, round(avg(t.points)::numeric, 1) as average
    from private.game_totals(p_competitions, p_until, null) t
    join profiles p on p.id = t.user_id
    join clubs c on c.id = p.club_id and c.validated
    group by c.id
    having count(*) >= (select min_players from club_ranking_settings where id)
  ), ranked as (
    select k.id, k.average, rank() over (order by k.average desc) as rank,
           row_number() over (order by k.average desc, k.id) as line
    from clubs_ k
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'points', r.average, 'rank', r.rank)
                            order by r.line), '[]')
  from ranked r
  where r.line <= 2
$$;
revoke execute on function private.game_club_top(uuid[], date) from public, anon, authenticated;

-- Each evening of a competition with a final scored, as src/domain/game-moments.ts reads it:
-- [{day, first_of_season, general: {before, after}, families: [{animal, players, before, after}],
--   clubs: {before, after}, podiums: [{event_id, predictions, finders}]}]. « Before » is the end
-- of the evening before in the season (any competition), « after » the end of this one. Admin
-- only: the computation of points publishes the moments.
create function admin_game_evenings(p_competition text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_competition competitions%rowtype;
  v_season      uuid[];
  v_result      jsonb := '[]';
  v_day         date;
  v_before      date;
begin
  if not is_admin() then
    raise exception 'only an admin publishes the moments' using errcode = '42501';
  end if;
  select * into v_competition from competitions where slug = p_competition;
  -- A draft tells nothing: its points count in no ranking of the players.
  if not found or v_competition.is_draft then
    return '[]';
  end if;
  -- The published competitions of its season: the general ranking of the season counts them.
  select array_agg(c.id) into v_season
  from competitions c
  where not c.is_draft and season_of(c.ends_on) = season_of(v_competition.ends_on);
  v_season := coalesce(v_season, '{}') || v_competition.id;

  for v_day in
    select distinct private.game_day(e.starts_at)
    from events e
    where e.competition_id = v_competition.id
      and exists (select 1 from score_events s where s.event_id = e.id and s.source = 'prediction')
    order by 1
  loop
    -- The last evening of the season with a final scored before this one.
    select max(private.game_day(e.starts_at)) into v_before
    from score_events s join events e on e.id = s.event_id
    where s.competition_id = any(v_season) and private.game_day(e.starts_at) < v_day;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'day', v_day,
      'first_of_season', v_before is null,
      'general', jsonb_build_object(
        'before', case when v_before is null then '[]'::jsonb
                       else private.game_top(v_season, v_before, null) end,
        'after', private.game_top(v_season, v_day, null)),
      'families', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'animal', f.animal,
                 'players', f.players,
                 'before', case when v_before is null then '[]'::jsonb
                                else private.game_top(v_season, v_before, f.animal) end,
                 'after', private.game_top(v_season, v_day, f.animal)) order by f.animal), '[]')
        from (select a.animal, count(*)::int as players
              from private.family_ranking_animals() a group by a.animal) f),
      'clubs', jsonb_build_object(
        'before', case when v_before is null then '[]'::jsonb
                       else private.game_club_top(v_season, v_before) end,
        'after', private.game_club_top(v_season, v_day)),
      'podiums', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'event_id', e.id,
                 'predictions', (select count(*) from predictions pr
                                 join profiles p on p.id = pr.user_id
                                 where pr.event_id = e.id and p.blocked_at is null),
                 'finders', (select count(*) from score_events s
                             join profiles p on p.id = s.user_id
                             where s.event_id = e.id and s.source = 'prediction'
                               and p.blocked_at is null
                               and s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))
                 order by e.starts_at, e.id), '[]')
        from events e
        where e.competition_id = v_competition.id
          and private.game_day(e.starts_at) = v_day
          and exists (select 1 from score_events s
                      where s.event_id = e.id and s.source = 'prediction'))
    ));
  end loop;
  return v_result;
end $$;
revoke execute on function admin_game_evenings(text) from public, anon;
grant execute on function admin_game_evenings(text) to authenticated;

-- Publishes the moments of the evenings p_days of a competition:
-- [{key, kind, day, user_id?, other_user_id?, club_id?, other_club_id?, animal?, event_id?,
--   data?}]. The n° 1 moments of those evenings, and the rare podiums of the competition's finals
-- on them, that the computation no longer finds are taken out; the others are kept once, updated
-- when they changed (the n° 1 at the end of the evening). Returns how many are new or changed.
create function admin_publish_game_moments(p_competition text, p_days date[], p_moments jsonb)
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
revoke execute on function admin_publish_game_moments(text, date[], jsonb) from public, anon;
grant execute on function admin_publish_game_moments(text, date[], jsonb) to authenticated;

-- The latest big moments, latest evening first (100 at most), as « Ma communauté » tells them:
-- pseudos, bibs, points, clubs, never a player's id. `is_me`: the reader is the new n° 1, plays
-- for the new 1st club or found the rare podium, worked out for them alone. A moment of a blocked
-- player, of a club no longer validated or of a draft is left out; a blocked runner-up is not
-- named. Signed-in players only.
create function game_moments(p_limit int default 40)
returns table (key text, kind text, day date, competition_name text, competition_slug text,
               event_slug text, discipline text, gender text, pseudo text, bib_number int,
               bib_color text, other_pseudo text, club_name text, other_club_name text,
               animal text, data jsonb, is_me boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select g.key, g.kind, g.day, c.name, c.slug, e.slug, e.discipline, e.gender::text,
         p.pseudo, p.bib_number::int, p.bib_color, o.pseudo, k.name, ok.name, g.animal, g.data,
         case g.kind
           when 'club_leader' then exists (select 1 from profiles me
                                           where me.id = auth.uid() and me.club_id = g.club_id)
           when 'rare_podium' then exists (
             select 1 from score_events s
             where s.user_id = auth.uid() and s.event_id = g.event_id
               and s.source = 'prediction'
               and s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]')
           else coalesce(g.user_id = auth.uid(), false)
         end
  from game_moments g
  join competitions c on c.id = g.competition_id and not c.is_draft
  left join events e on e.id = g.event_id
  left join profiles p on p.id = g.user_id
  left join profiles o on o.id = g.other_user_id and o.blocked_at is null
  left join clubs k on k.id = g.club_id
  left join clubs ok on ok.id = g.other_club_id and ok.validated
  where auth.uid() is not null
    and (g.user_id is null or p.blocked_at is null)
    and (g.club_id is null or k.validated)
  order by g.day desc, g.published_at desc, g.key
  limit least(greatest(coalesce(p_limit, 40), 1), 100)
$$;
revoke execute on function game_moments(int) from public, anon;
grant execute on function game_moments(int) to authenticated;
