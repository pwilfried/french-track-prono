-- #2341 (boards/1833 overviews 5 and 6): the players follow their pentathlon, then read its ranking;
-- the winner gets a trophy.
--
-- - my_pentathlon also gives, from the lock on, the right answers validated so far with the player's
--   own points, and the podiums that say where the other questions stand.
-- - pentathlon_ranking: a ranking of its own, the sum of the points; nothing is written in
--   score_events, so neither the general ranking nor the leagues move. It gives a pseudo, points and
--   a place, never an answer nor an account. A blocked player is not in it, even for themselves; a
--   deleted one has no answer left (cascade).
-- - The trophy `pentathlon` is drawn with the others (src/domain/trophies.ts) once the final ranking
--   is computed: gold for every player tied first. Its `league_id` and `league_name` hold the
--   championship, so that two championships of a season give two trophies.

alter table trophies drop constraint trophies_kind_check;
alter table trophies add constraint trophies_kind_check
  check (kind in ('general', 'league', 'manager', 'pentathlon', 'chrono', 'record', 'witness'));
-- A ranking gives a metal, a feat none.
alter table trophies drop constraint trophies_check;
alter table trophies add constraint trophies_check
  check ((kind in ('general', 'league', 'manager', 'pentathlon')) = (metal is not null));
alter table trophy_news drop constraint trophy_news_kind_check;
alter table trophy_news add constraint trophy_news_kind_check
  check (kind in ('general', 'league', 'manager', 'pentathlon', 'chrono', 'record', 'witness'));

-- The podium of each final of a competition: what the medal questions are counted from.
create function private.pentathlon_finals(p_competition uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'family', d.family, 'starts_at', e.starts_at,
    'medallists', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'country_code', t.country_code, 'rank', r.rank,
        'team', t.kind <> 'athlete') order by r.rank, t.name)
      from results r join athletes t on t.id = r.athlete_id
      where r.event_id = e.id and r.rank <= 3), '[]'::jsonb)) order by e.starts_at, e.id),
    '[]'::jsonb)
  from events e left join disciplines d on d.name = e.discipline
  where e.competition_id = p_competition and e.round = 'final'
$$;
revoke execute on function private.pentathlon_finals(uuid) from public, anon, authenticated;

-- As in 20261225030000_pentathlon_right_answers.sql, with the shared podiums above.
create or replace function admin_pentathlon_answers(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_competition uuid;
begin
  if not is_admin() then
    raise exception 'only an admin reads the right answers' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  return (
    select jsonb_build_object(
      'lock_at', pentathlon_lock_at(v_competition),
      'ranked_at', p.ranked_at,
      'players', (select count(distinct a.user_id)
                  from bonus_answers a join bonus_questions q on q.id = a.question_id
                  where q.competition_id = v_competition),
      'questions', (
        select jsonb_agg(jsonb_build_object(
          'id', q.id, 'label', q.label, 'answer_type', q.answer_type, 'help', q.help,
          'choices', q.choices, 'points', q.points, 'points_per_gap', q.points_per_gap,
          'right_answers', q.correct_answers,
          'given', array(select distinct a.answer from bonus_answers a where a.question_id = q.id
                         order by a.answer)) order by q.position)
        from bonus_questions q where q.competition_id = v_competition),
      'athletes', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
                                            'country_code', t.country_code) order by t.name)
        from athletes t
        where t.id::text in (
          select unnest(q.correct_answers) from bonus_questions q
          where q.competition_id = v_competition and q.answer_type = 'athlete')), '[]'::jsonb),
      'finals', private.pentathlon_finals(v_competition))
    from pentathlons p
    where p.competition_id = v_competition and p.published_at is not null);
end $$;

-- The points of each player who answered one question at least, without the blocked ones.
create function private.pentathlon_totals(p_competition uuid)
returns table (user_id uuid, points int)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(sum(a.points_awarded), 0)::int
  from bonus_answers a
  join bonus_questions q on q.id = a.question_id
  join profiles p on p.id = a.user_id
  where q.competition_id = p_competition and p.blocked_at is null
  group by a.user_id
$$;
revoke execute on function private.pentathlon_totals(uuid) from public, anon, authenticated;

-- The players tied first, with points.
create function private.pentathlon_winners(p_competition uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(w.user_id order by w.user_id), '[]'::jsonb)
  from (select t.user_id, t.points, rank() over (order by t.points desc) as rank
        from private.pentathlon_totals(p_competition) t) w
  where w.rank = 1 and w.points > 0
$$;
revoke execute on function private.pentathlon_winners(uuid) from public, anon, authenticated;

-- As in 20261225020000_pentathlon_answers.sql, with the follow-up: right answers, points and podiums
-- are given from the lock on only, whatever is stored, never while the players can still answer.
create or replace function my_pentathlon(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lock_at', pentathlon_lock_at(c.id),
    'ranked_at', p.ranked_at,
    'questions', (
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'label', q.label, 'answer_type', q.answer_type, 'help', q.help,
        'choices', q.choices, 'points', q.points, 'points_per_gap', q.points_per_gap,
        'answer', a.answer,
        'athlete', (select jsonb_build_object('name', t.name, 'country_code', t.country_code)
                    from athletes t where q.answer_type = 'athlete' and t.id::text = a.answer),
        'right_answers', case when l.locked then q.correct_answers end,
        'points_awarded', case when l.locked then a.points_awarded end
      ) order by q.position)
      from bonus_questions q
      left join bonus_answers a on a.question_id = q.id and a.user_id = auth.uid()
      where q.competition_id = c.id),
    -- The athletes among the right answers.
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
                                          'country_code', t.country_code) order by t.name)
      from athletes t
      where t.id::text in (
        select unnest(q.correct_answers) from bonus_questions q
        where l.locked and q.competition_id = c.id and q.answer_type = 'athlete')), '[]'::jsonb),
    'finals', case when l.locked
                   then private.pentathlon_finals(c.id) else '[]'::jsonb end)
  from competitions c join pentathlons p on p.competition_id = c.id
  cross join lateral (
    select coalesce(pentathlon_lock_at(c.id) <= now(), false) as locked) l
  where c.slug = p_slug and auth.uid() is not null and private.open_pentathlon(c.id)
$$;
revoke execute on function my_pentathlon(text) from public, anon;
grant execute on function my_pentathlon(text) to authenticated;

-- One page of the ranking: the players at positions p_offset + 1 to p_offset + p_limit (100 at
-- most), plus the caller's line. Empty until a first answer is validated. `line_no` orders the lines
-- (ties listed by pseudo); `players` counts every player ranked.
create function pentathlon_ranking(p_slug text, p_offset int default 0, p_limit int default 50)
returns table (line_no int, rank int, pseudo text, bib_number smallint, bib_color text, points int,
               is_me boolean, players int)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select t.user_id, t.points, p.pseudo, p.bib_number, p.bib_color,
           rank() over (order by t.points desc) as rank,
           row_number() over (order by t.points desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players
    from competitions c
    cross join lateral private.pentathlon_totals(c.id) t
    join profiles p on p.id = t.user_id
    where c.slug = p_slug and auth.uid() is not null and private.open_pentathlon(c.id)
      and pentathlon_lock_at(c.id) <= now()
      and exists (select 1 from bonus_questions q
                  where q.competition_id = c.id and q.correct_answers is not null)
  )
  select r.line_no::int, r.rank::int, r.pseudo, r.bib_number, r.bib_color, r.points,
         r.user_id = auth.uid(), r.players::int
  from ranked r
  where (r.line_no > greatest(coalesce(p_offset, 0), 0)
         and r.line_no <= greatest(coalesce(p_offset, 0), 0)::bigint
                          + least(greatest(coalesce(p_limit, 50), 0), 100))
     or r.user_id = auth.uid()
  order by r.line_no
$$;
revoke execute on function pentathlon_ranking(text, int, int) from public, anon;
grant execute on function pentathlon_ranking(text, int, int) to authenticated;

-- As in 20261224200000_trophy_witness_pending.sql, with the winners of the pentathlons whose final
-- ranking is computed.
create or replace function admin_trophy_facts(p_season integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin draws the trophies' using errcode = '42501';
  end if;
  with season_competitions as (
    select lc.league_id, lc.competition_id, lc.added_at, c.slug, c.ends_on
    from league_competitions lc join competitions c on c.id = lc.competition_id
    where season_of(c.ends_on) = p_season
  ),
  league_json as (
    select jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'closed', l.closed_at is not null,
      'members', private.league_member_periods(l.id),
      'competitions', (select jsonb_agg(jsonb_build_object('slug', sc.slug, 'ends_on', sc.ends_on,
                                                           'added_at', sc.added_at)
                                        order by sc.ends_on, sc.slug)
                       from season_competitions sc where sc.league_id = l.id),
      'families', coalesce((select jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)
                                             order by f.family)
                            from league_families f where f.league_id = l.id), '[]'::jsonb),
      'jokers', coalesce((select jsonb_agg(jsonb_build_object(
                                  'user_id', jp.user_id,
                                  'event_id', jp.event_id,
                                  'kind', jp.kind,
                                  'target_id', jp.target_id,
                                  'mark', jp.mark,
                                  'played_at', jp.played_at,
                                  'missed', private.joker_given_back(jp.league_id, jp.user_id,
                                                                     jp.event_id, jp.kind))
                                           order by jp.event_id, jp.user_id)
                          from league_joker_plays jp join events e on e.id = jp.event_id
                          where jp.league_id = l.id
                            and exists (select 1 from season_competitions sc
                                        where sc.league_id = l.id
                                          and sc.competition_id = e.competition_id)),
                         '[]'::jsonb)
    ) as j
    from leagues l
    where exists (select 1 from season_competitions sc where sc.league_id = l.id)
  )
  select jsonb_build_object(
    'witness_id', private.trophy_witness_for(p_season),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on)
                       order by c.ends_on, c.slug)
      from competitions c
      where season_of(c.ends_on) = p_season), '[]'::jsonb),
    'leagues', coalesce((select jsonb_agg(j) from league_json), '[]'::jsonb),
    'manager', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', h.league_id,
               'league_name', coalesce(ml.name, ''),
               'ended_at', h.ended_at,
               'standings', (select jsonb_agg(jsonb_build_object('user_id', x ->> 'user_id',
                                                                 'rank', (x ->> 'rank')::int))
                             from jsonb_array_elements(h.standings) x))
             order by h.ended_at, h.league_id)
      from manager_honours h left join manager_leagues ml on ml.id = h.league_id
      where season_of((h.ended_at at time zone 'Europe/Paris')::date) = p_season), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'league_id', x.league_id)
                       order by x.league_id nulls first, x.user_id)
      from ranking_exclusions x where x.season = p_season), '[]'::jsonb),
    'pentathlons', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                                          'winners', private.pentathlon_winners(c.id))
                       order by c.ends_on, c.slug)
      from pentathlons p join competitions c on c.id = p.competition_id
      where p.ranked_at is not null and private.open_pentathlon(c.id)
        and season_of(c.ends_on) = p_season), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- As in 20261224200000_trophy_witness_pending.sql, the pentathlon after the leagues.
create or replace function admin_trophy_roll(p_season int, p_league uuid default null)
returns table (id uuid, user_id uuid, pseudo text, kind text, metal text, league_id uuid,
               league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select t.id, t.user_id, p.pseudo, t.kind, t.metal, t.league_id, t.league_name
  from trophies t join profiles p on p.id = t.user_id
  where t.season = p_season and (p_league is null or t.league_id = p_league)
  order by array_position(array['general', 'league', 'manager', 'pentathlon', 'chrono',
                                'record', 'witness'], t.kind),
           array_position(array['gold', 'silver', 'bronze'], t.metal), p.pseudo
  limit 200;
end $$;

-- As in 20261224200000_trophy_witness_pending.sql: a championship (pentathlon) is not a league.
create or replace function admin_trophy_leagues(p_season int) returns table (league_id uuid, league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select distinct on (t.league_id) t.league_id, t.league_name
  from trophies t
  where t.season = p_season and t.league_id is not null and t.kind <> 'pentathlon'
  order by t.league_id, t.awarded_at desc;
end $$;
