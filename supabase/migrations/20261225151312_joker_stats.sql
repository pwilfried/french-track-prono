-- #1312: Back-office › Jokers shows each joker with its figures of the current season, computed
-- here and read by the admin only: the leagues that have it, the creators told when it is turned
-- on, how often it was played, what it changed in the points and how often it paid.
-- - A card is played once its event (its matchday in the Manager) is locked, unless it went back
--   to the hand (private.joker_given_back); « Transfert express », once signed.
-- - A competition belongs to the season of its last day (season_of).
-- - The points come from what each computation stored: the score line and its joker points,
--   league_moments for « Sabotage » and « Miroir » (what they did when the event was first scored),
--   manager_scores.joker_effects for the Manager.
-- No league changes: turning a joker on stays set_joker_active(), in the History.
-- Error code: 42501 not an admin.

-- The margin of « Chrono » for a family of disciplines, as chronoMargin() in
-- src/domain/league-jokers.ts.
create function private.chrono_margin(p_family text) returns numeric
language sql immutable set search_path = public as $$
  select case
    when p_family in ('sprint', 'hurdles', 'relay') then 0.1
    when p_family = 'middle' then 1
    when p_family = 'long' then 3
    when p_family in ('horizontal_jumps', 'vertical_jumps') then 0.05
    when p_family = 'throws' then 0.3
    when p_family = 'combined' then 50
  end
$$;
revoke execute on function private.chrono_margin(text) from public, anon, authenticated;

-- leagues: the open leagues (not closed, season not over) that have the joker.
-- told: the private leagues not started that do not have it, whose creator is told once it is on
--   (league_new_jokers, manager_league_new_jokers); others: the other open leagues of the game.
-- played: the cards played this season; played_leagues: the open leagues they were played in.
-- measured: the cards played whose points exist; points: what they changed on average, for the
--   player, or for the target of a « Sabotage » and a « Faux départ » (negative); winners: how
--   many changed something the right way. Nothing measured for « Espion », « Scout » and
--   « Transfert express », which have no effect on the points.
create function admin_joker_stats()
returns table (game text, kind text, leagues int, told int, others int, played int,
               played_leagues int, measured int, points numeric, winners int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_season int := season_of((now() at time zone 'Europe/Paris')::date);
begin
  if not is_admin() then
    raise exception 'only an admin reads the figures of the jokers' using errcode = '42501';
  end if;
  return query
  with open_leagues as materialized (
    select 'predictions' as game, l.id,
           not l.is_public and not private.league_jokers_frozen(l.id) as waiting
    from leagues l where l.closed_at is null
    union all
    select 'manager', l.id, not l.is_public and l.mercato_opened_at is null
    from manager_leagues l
    where not exists (select 1 from manager_honours h where h.league_id = l.id)
  ),
  held as materialized (
    select o.game, o.id as league_id, o.waiting, lj.kind
    from open_leagues o join league_jokers lj on lj.league_id = o.id
    where o.game = 'predictions'
    union all
    select o.game, o.id, o.waiting, mj.kind
    from open_leagues o join manager_league_jokers mj on mj.league_id = o.id
    where o.game = 'manager'
  ),
  season_competitions as materialized (
    select c.id, private.manager_locked(c.id) as locked,
           (select s.value from competition_scale(c.slug) s where s.key = 'joker_chrono') as chrono
    from competitions c where season_of(c.ends_on) = v_season
  ),
  cards as materialized (
    select 'predictions' as game, p.kind, p.league_id,
           case
             when s.id is null or p.kind = 'spy' then null
             when p.kind = 'sabotage'
               then coalesce((m.data ->> 'points')::numeric - (m.data ->> 'before')::numeric, 0)
             when p.kind = 'mirror' then coalesce((m.data ->> 'points')::numeric - s.points, 0)
             when p.kind = 'chrono'
               -- To the hundredth, as withinTolerance() in src/domain/discipline.ts.
               then case when round(abs(p.mark - (s.detail ->> 'winnerMark')::numeric) * 100)
                              <= round(private.chrono_margin(d.family) * 100)
                         then c.chrono else 0 end
             -- A line computed before the joker existed counts its general points.
             else coalesce((s.detail -> 'jokers' ->> p.kind)::numeric - s.points, 0)
           end as change
    from league_joker_plays p
    join events e on e.id = p.event_id and e.lock_at <= now()
    join season_competitions c on c.id = e.competition_id
    join disciplines d on d.name = e.discipline
    left join score_events s on s.event_id = p.event_id and s.user_id = p.user_id
                            and s.source = 'prediction'
    left join league_moments m on p.kind in ('sabotage', 'mirror') and m.league_id = p.league_id
                              and m.key = p.kind || ':' || p.event_id || ':' || p.user_id
    where not private.joker_given_back(p.league_id, p.user_id, p.event_id, p.kind)
    union all
    select 'manager', p.kind, p.league_id,
           (select (x ->> 'points')::numeric
            from manager_scores s, jsonb_array_elements(s.joker_effects) x
            where s.league_id = p.league_id and s.competition_id = p.competition_id
              and s.user_id = p.user_id and s.complete
              and x ->> 'by' = 'me' and x ->> 'kind' = p.kind
            limit 1)
    from manager_joker_plays p join season_competitions c on c.id = p.competition_id and c.locked
    union all
    select 'manager', t.kind, t.league_id, null
    from manager_express_transfers t
    where season_of((t.signed_at at time zone 'Europe/Paris')::date) = v_season
  )
  select j.game, j.kind, h.leagues, g.waiting - h.waiting, g.leagues - g.waiting + h.waiting,
         p.played, p.played_leagues, p.measured, p.points, p.winners
  from jokers j
  cross join lateral (
    select count(*)::int as leagues, (count(*) filter (where o.waiting))::int as waiting
    from open_leagues o where o.game = j.game) g
  cross join lateral (
    select count(*)::int as leagues, (count(*) filter (where o.waiting))::int as waiting
    from held o where o.game = j.game and o.kind = j.kind) h
  cross join lateral (
    select count(*)::int as played,
           (count(distinct k.league_id) filter (
             where exists (select 1 from open_leagues o
                           where o.game = k.game and o.id = k.league_id)))::int as played_leagues,
           count(k.change)::int as measured,
           round(avg(k.change), 1) as points,
           (count(*) filter (where case when k.kind in ('sabotage', 'false_start')
                                        then k.change < 0 else k.change > 0 end))::int as winners
    from cards k where k.game = j.game and k.kind = j.kind) p
  order by j.game desc, j.position;
end $$;
revoke execute on function admin_joker_stats() from public, anon;
grant execute on function admin_joker_stats() to authenticated;
