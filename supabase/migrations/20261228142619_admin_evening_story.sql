-- #2619: the figures behind the « Stories » images of the back-office, for one competition on one
-- evening (private.game_day: the night until 6 am belongs to the evening before). Counts only, to an
-- admin only (is_admin(), second factor included): never a pseudo, an e-mail or a player id.
--   counts      null while the predictions of the final are open, admin included (publishing the
--               trend would sway the players), and for a cancelled final.
--   Who counts  the players neither blocked nor invented (@example.test, as isDemoEmail in
--               src/domain/demo-player.ts). event_consensus keeps both, so it is not used here.
--   exact_places, perfect  places found, with the rule of scorePrediction (src/domain/scoring.ts): a
--               tied athlete is found at the shared rank, and « autre athlète » (null) stands for any
--               athlete without odds.
-- The minimum of predictions below which no percentage shows is STORY_MIN_PREDICTIONS, in
-- src/domain/evening-story.ts. Null when the competition is unknown or a draft, or has no final that evening.
create function admin_evening_story(p_competition text, p_day date)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the figures of an evening' using errcode = '42501';
  end if;
  return (
    with finals as materialized (
      select e.id, e.slug, e.discipline, d.family, e.gender, e.starts_at, e.lock_at,
             c.name as competition_name,
             e.lock_at <= now() as locked,
             e.cancelled_at is not null as cancelled,
             e.status = 'finished' and e.cancelled_at is null as finished,
             e.lock_at <= now() and e.cancelled_at is null as shown
      from events e
      join competitions c on c.id = e.competition_id
      join disciplines d on d.name = e.discipline
      where c.slug = p_competition and not c.is_draft and e.round = 'final'
        and private.game_day(e.starts_at) = p_day
    ),
    players as materialized (
      select p.id
      from profiles p
      join auth.users u on u.id = p.id
      where p.blocked_at is null
        and lower(btrim(coalesce(u.email, ''))) not like '_%@example.test'
    ),
    -- The athletes of each step (several on a tie), and whether « autre athlète » finds it.
    official as (
      select r.event_id, r.rank, array_agg(r.athlete_id) as athletes,
             bool_or(not exists (select 1 from event_odds o
                                 where o.event_id = r.event_id and o.athlete_id = r.athlete_id))
               as other
      from results r
      join finals f on f.id = r.event_id and f.shown
      where r.rank <= 3
      group by r.event_id, r.rank
    ),
    picks as materialized (
      select pr.event_id, pr.user_id, pr.p1, pr.p2, pr.p3,
             coalesce(pr.p1 = any(o1.athletes), o1.other, false)::int
               + coalesce(pr.p2 = any(o2.athletes), o2.other, false)::int
               + coalesce(pr.p3 = any(o3.athletes), o3.other, false)::int as hits
      from predictions pr
      join finals f on f.id = pr.event_id and f.shown
      join players p on p.id = pr.user_id
      left join official o1 on o1.event_id = pr.event_id and o1.rank = 1
      left join official o2 on o2.event_id = pr.event_id and o2.rank = 2
      left join official o3 on o3.event_id = pr.event_id and o3.rank = 3
    ),
    totals as (
      select event_id, count(*) as predictions, sum(hits) as exact_places,
             count(*) filter (where hits = 3) as perfect
      from picks group by event_id
    ),
    placed as (
      select k.event_id, v.athlete_id,
             count(*) filter (where v.place = 1) as first,
             count(*) filter (where v.place = 2) as second,
             count(*) filter (where v.place = 3) as third
      from picks k
      cross join lateral (values (1, k.p1), (2, k.p2), (3, k.p3)) as v(place, athlete_id)
      where v.athlete_id is not null
      group by k.event_id, v.athlete_id
    ),
    start_lists as (
      select en.event_id,
             jsonb_agg(jsonb_build_object(
               'athlete_id', a.id, 'name', a.name, 'country_code', a.country_code,
               'first', coalesce(pl.first, 0), 'second', coalesce(pl.second, 0),
               'third', coalesce(pl.third, 0),
               'rank', case when r.rank <= 3 then r.rank end) order by a.id) as athletes
      from entries en
      join finals f on f.id = en.event_id and f.shown
      join athletes a on a.id = en.athlete_id
      left join placed pl on pl.event_id = en.event_id and pl.athlete_id = en.athlete_id
      left join results r on r.event_id = en.event_id and r.athlete_id = en.athlete_id
      group by en.event_id
    ),
    challenges as (
      select ft.event_id,
             jsonb_build_object(
               'podium', jsonb_build_array(ft.p1, ft.p2, ft.p3),
               'points', ft.points,
               'players', count(p.id),
               'beaten_by', count(p.id) filter (where s.points > ft.points)) as challenge
      from frenchtrack_picks ft
      join finals f on f.id = ft.event_id and f.shown
      left join score_events s on s.event_id = ft.event_id and s.source = 'prediction'
      left join players p on p.id = s.user_id
      group by ft.event_id
    )
    select case when count(*) > 0 then jsonb_build_object(
      'competition_name', min(f.competition_name),
      'players', (select count(distinct user_id) from picks),
      'finals', jsonb_agg(jsonb_build_object(
        'event_id', f.id, 'slug', f.slug, 'discipline', f.discipline, 'family', f.family,
        'gender', f.gender, 'starts_at', f.starts_at, 'lock_at', f.lock_at,
        'locked', f.locked, 'cancelled', f.cancelled, 'finished', f.finished,
        'counts', case when f.shown then jsonb_build_object(
          'predictions', coalesce(t.predictions, 0),
          'exact_places', coalesce(t.exact_places, 0),
          'perfect', coalesce(t.perfect, 0),
          'athletes', coalesce(l.athletes, '[]'::jsonb),
          'challenge', ch.challenge) end)
        order by f.starts_at, f.id)) end
    from finals f
    left join totals t on t.event_id = f.id
    left join start_lists l on l.event_id = f.id
    left join challenges ch on ch.event_id = f.id
  );
end $$;
revoke execute on function admin_evening_story(text, date) from public, anon;
grant execute on function admin_evening_story(text, date) to authenticated;
