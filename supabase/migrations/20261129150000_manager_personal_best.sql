-- « Record perso » (#1250, decision of the owner, 29 Nov 2026): a Manager joker on one of the
-- player's starters. If the starter beats their personal best in the discipline they are lined up
-- in, their points of the head-to-head are doubled (src/domain/manager-jokers.ts). Equalled: no
-- bonus. Once in the season, as the other Manager jokers.
--
-- The record of reference is the PR of the athlete page (Wikidata, results or typed by the admin)
-- copied with the card, when it is played: the card changes until the lock, so the copy is the one
-- of the lock; a later update of the athlete page (Wikidata, or the result itself, which the
-- trigger of the results writes as the new PR) changes nothing. A starter without a known PR in
-- their discipline cannot get the card.
--
-- The feed tells a record broken: `manager_feed` lists the « Record perso » that doubled a line.
-- Error codes as in 20261122150000_manager_jokers.sql; FT050 also for a target that is not a
-- starter of the match sheet, or a starter without a known personal best.

insert into jokers (game, kind, position) values ('manager', 'personal_best', 6);

-- The Manager leagues already created get it too, as the five others in #1091.
insert into manager_league_jokers (league_id, kind)
select l.id, 'personal_best' from manager_leagues l
on conflict do nothing;

-- The record copied with the card: mark as written on the athlete page, and as a number
-- (seconds, metres or points) to compare. `discipline`: the one of the record.
alter table manager_joker_plays
  add column record_mark text,
  add column record_value numeric;

do $$
declare
  v_name text;
begin
  select conname into v_name from pg_constraint
  where conrelid = 'manager_joker_plays'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%extended_bench%'
    and pg_get_constraintdef(oid) not like '%home_advantage%'
    and pg_get_constraintdef(oid) not like '%replaced_id%';
  execute format('alter table manager_joker_plays drop constraint %I', v_name);
end $$;
alter table manager_joker_plays
  add constraint manager_joker_plays_discipline_check
    check (kind in ('extended_bench', 'coaching', 'personal_best') or discipline is null),
  add constraint manager_joker_plays_record_check
    check (kind = 'personal_best' or (record_mark is null and record_value is null)),
  add constraint manager_joker_plays_record_pair_check
    check ((record_mark is null) = (record_value is null));

-- Whether an athlete is a starter of the match sheet of a player.
create function private.manager_is_starter(p_league uuid, p_competition uuid, p_user uuid,
                                           p_athlete uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from manager_lineups l
                 where l.league_id = p_league and l.competition_id = p_competition
                   and l.user_id = p_user and p_athlete = any (l.athlete_ids))
$$;
revoke execute on function private.manager_is_starter(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;

-- The discipline a starter counts in: the one of their place on the sheet, else their first
-- option, as for the coaching.
create function private.manager_starter_discipline(p_league uuid, p_competition uuid, p_user uuid,
                                                   p_athlete uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select e.discipline from manager_lineup_entries e
     where e.league_id = p_league and e.competition_id = p_competition and e.user_id = p_user
       and e.athlete_id = p_athlete and e.role = 'starter'),
    (select o.discipline from private.manager_discipline_options(p_competition, p_athlete) o
     where o.rank = 1))
$$;
revoke execute on function private.manager_starter_discipline(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;

-- The starters of the signed-in player's match sheet, each with the discipline they count in and
-- their personal best in it (nulls without one): the list of « Record perso ».
create function manager_starter_records(p_league uuid, p_competition uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'athlete_id', s.athlete_id, 'discipline', s.discipline,
             'mark', r.mark, 'value', r.mark_value, 'unit', coalesce(d.unit, 'time'))
           order by s.n)
    from manager_lineups l
    cross join lateral (
      select u.athlete_id, u.n,
             private.manager_starter_discipline(p_league, p_competition, v_uid, u.athlete_id)
               as discipline
      from unnest(l.athlete_ids) with ordinality as u(athlete_id, n)) s
    left join disciplines d on d.name = s.discipline
    left join athlete_records r
      on r.athlete_id = s.athlete_id and r.discipline = s.discipline and r.kind = 'pr'
    where l.league_id = p_league and l.competition_id = p_competition and l.user_id = v_uid),
    '[]'::jsonb);
end $$;
revoke execute on function manager_starter_records(uuid, uuid) from public, anon;
grant execute on function manager_starter_records(uuid, uuid) to authenticated;

-- As in 20261122150000_manager_jokers.sql; « Record perso » aims at a starter with a known
-- personal best in their discipline, copied with the card.
create or replace function play_manager_joker(p_league uuid, p_competition uuid, p_kind text,
                                   p_athlete uuid default null, p_discipline text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_home boolean;
  v_opponent uuid;
  v_discipline text;
  v_record athlete_records%rowtype;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  if now() >= private.manager_lineup_lock(p_competition) then
    raise exception 'lineup locked: the competition has started' using errcode = 'FT023';
  end if;
  if not exists (select 1 from manager_league_jokers where league_id = p_league and kind = p_kind)
     or exists (select 1 from manager_joker_plays
                where league_id = p_league and user_id = v_uid and kind = p_kind
                  and competition_id <> p_competition) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  select d.home, d.opponent_id into v_home, v_opponent
  from private.manager_duel_side(p_league, p_competition, v_uid) d;
  if v_opponent is null then
    raise exception 'no head-to-head on this competition' using errcode = 'FT048';
  end if;
  if p_kind = 'home_advantage' and not v_home then
    raise exception 'the home advantage is played at home' using errcode = 'FT049';
  end if;

  if p_kind in ('coaching', 'home_advantage') then
    if p_athlete is not null or p_discipline is not null then
      raise exception 'this joker has no target' using errcode = 'FT050';
    end if;
  elsif p_athlete is null
     or (p_kind = 'false_start'
         and not exists (select 1 from private.manager_team(p_league, v_opponent) t
                         where t.athlete_id = p_athlete))
     or (p_kind in ('captain', 'extended_bench', 'personal_best')
         and not exists (select 1 from private.manager_team(p_league, v_uid) t
                         where t.athlete_id = p_athlete))
     or (p_kind = 'extended_bench'
         and private.manager_on_sheet(p_league, p_competition, v_uid, p_athlete))
     or (p_kind = 'personal_best'
         and not private.manager_is_starter(p_league, p_competition, v_uid, p_athlete)) then
    raise exception 'this target does not fit the joker' using errcode = 'FT050';
  elsif p_kind <> 'extended_bench' and p_discipline is not null then
    raise exception 'this joker has no discipline' using errcode = 'FT050';
  end if;
  if p_kind = 'extended_bench' then
    select o.discipline into v_discipline
    from private.manager_discipline_options(p_competition, p_athlete) o
    where o.discipline = coalesce(p_discipline, o.discipline)
    order by o.rank limit 1;
    if v_discipline is null then
      raise exception 'the athlete cannot count in this discipline' using errcode = 'FT050';
    end if;
  end if;

  if p_kind = 'personal_best' then
    v_discipline := private.manager_starter_discipline(p_league, p_competition, v_uid, p_athlete);
    select * into v_record from athlete_records r
    where r.athlete_id = p_athlete and r.discipline = v_discipline and r.kind = 'pr';
    if v_record.mark is null then
      raise exception 'no personal best known for this starter' using errcode = 'FT050';
    end if;
  end if;

  delete from manager_joker_plays
  where league_id = p_league and user_id = v_uid and competition_id = p_competition;
  insert into manager_joker_plays (league_id, user_id, competition_id, kind, athlete_id, discipline,
                                   record_mark, record_value)
  values (p_league, v_uid, p_competition, p_kind, p_athlete, v_discipline, v_record.mark,
          v_record.mark_value);
end $$;

-- As in 20261122150000_manager_jokers.sql, with the record of « Record perso ».
create or replace function admin_manager_scoring_sheet(p_competition text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_id uuid;
  v_venue text;
begin
  if not is_admin() then
    raise exception 'only an admin can score the Manager' using errcode = '42501';
  end if;
  select id, venue into v_id, v_venue from competitions where slug = p_competition;
  if v_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'competition_id', v_id,
    'lock_at', private.manager_lineup_lock(v_id),
    'indoor', v_venue = 'indoor',
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', m.league_id, 'user_id', m.user_id,
               'bonuses', coalesce(l.rules -> 'bonuses', '{}'::jsonb),
               'tables_divisor', coalesce((l.rules ->> 'tablesDivisor')::numeric::int, 10),
               'lineup', private.manager_scoring_lineup(l.id, v_id, m.user_id),
               'joker', (
                 select jsonb_build_object(
                          'kind', jp.kind, 'athlete_id', jp.athlete_id,
                          'family', coalesce(private.manager_family(t.family),
                                             private.manager_family(d.family)),
                          'discipline', jp.discipline, 'replaced_id', jp.replaced_id,
                          'record', case when jp.record_value is not null then
                            jsonb_build_object('value', jp.record_value,
                                               'unit', coalesce(d.unit, 'time')) end)
                 from manager_joker_plays jp
                 left join private.manager_team(l.id, m.user_id) t on t.athlete_id = jp.athlete_id
                 left join disciplines d on d.name = jp.discipline
                 where jp.league_id = l.id and jp.user_id = m.user_id
                   and jp.competition_id = v_id))
             order by m.league_id, m.user_id)
      from manager_leagues l
      join manager_members m on m.league_id = l.id
      where v_id = any (l.competition_ids) and l.mercato_closed_at is not null), '[]'::jsonb),
    'duels', coalesce((
      select jsonb_agg(jsonb_build_object('league_id', f.league_id, 'home_id', f.home_id,
                                          'away_id', f.away_id)
                       order by f.league_id, f.home_id)
      from manager_matchdays md
      join manager_fixtures f on f.league_id = md.league_id and f.round = md.round
      where md.competition_id = v_id and not md.bonus), '[]'::jsonb),
    'performances', coalesce((
      select jsonb_agg(jsonb_build_object(
               'athlete_id', p.athlete_id, 'discipline', e.discipline, 'gender', e.gender,
               'unit', coalesce(d.unit, 'time'), 'round', e.round, 'status', p.status,
               'place', p.place, 'mark', p.mark, 'records', to_jsonb(p.records))
             order by p.event_id, p.athlete_id)
      from event_performances p
      join events e on e.id = p.event_id
      left join disciplines d on d.name = e.discipline
      where e.competition_id = v_id), '[]'::jsonb));
end $$;

-- As in 20261123110000_trophy_announcements.sql, with the records broken by « Record perso ».
create or replace function manager_feed(p_league uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'published', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', m.key, 'kind', m.kind, 'happened_at', m.happened_at, 'pseudo', p.pseudo,
               'bib_number', p.bib_number, 'bib_color', p.bib_color,
               'data', trophy_moment_data(m.kind, m.data))
             order by m.happened_at desc, m.key)
      from manager_moments m
      join profiles p on p.id = m.user_id
      where m.league_id = p_league
        -- A blocked player disappears from the league for the others, their moments too.
        and (m.user_id = auth.uid() or not is_blocked(m.user_id))), '[]'),
    'wins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'round', b.round, 'athlete_id', b.athlete_id, 'athlete', a.name, 'price', b.amount,
               'user_id', b.user_id, 'pseudo', p.pseudo, 'bib_number', p.bib_number,
               'bib_color', p.bib_color, 'closed_at', r.closed_at)
             order by b.round, b.athlete_id)
      from manager_round_bids b
      join manager_rounds r on r.league_id = b.league_id and r.round = b.round
      join athletes a on a.id = b.athlete_id
      join profiles p on p.id = b.user_id
      where b.league_id = p_league and b.won), '[]'),
    'duels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'round', f.round, 'competition_name', c.name, 'scored_at', sc.at,
               'home', jsonb_build_object('user_id', f.home_id, 'pseudo', hp.pseudo,
                                          'bib_number', hp.bib_number, 'bib_color', hp.bib_color,
                                          'score', coalesce(h.total, 0)),
               'away', jsonb_build_object('user_id', f.away_id, 'pseudo', ap.pseudo,
                                          'bib_number', ap.bib_number, 'bib_color', ap.bib_color,
                                          'score', coalesce(a.total, 0)))
             order by f.round, f.home_id)
      from manager_fixtures f
      join manager_matchdays d on d.league_id = f.league_id and d.round = f.round
      join competitions c on c.id = d.competition_id
      join profiles hp on hp.id = f.home_id
      join profiles ap on ap.id = f.away_id
      cross join lateral (select max(s.computed_at) as at from manager_scores s
                          where s.league_id = f.league_id
                            and s.competition_id = d.competition_id) sc
      left join manager_scores h
        on h.league_id = f.league_id and h.competition_id = d.competition_id
       and h.user_id = f.home_id
      left join manager_scores a
        on a.league_id = f.league_id and a.competition_id = d.competition_id
       and a.user_id = f.away_id
      where f.league_id = p_league and not d.bonus and sc.at is not null), '[]'),
    -- « Record perso » that doubled a line (#1250): the starter beat the record of the card.
    'records', coalesce((
      select jsonb_agg(jsonb_build_object(
               'round', md.round, 'competition_name', c.name, 'scored_at', s.computed_at,
               'athlete_id', a.id, 'athlete', a.name, 'user_id', s.user_id, 'pseudo', p.pseudo,
               'bib_number', p.bib_number, 'bib_color', p.bib_color)
             order by md.round, s.user_id)
      from manager_scores s
      join manager_matchdays md on md.league_id = s.league_id
                               and md.competition_id = s.competition_id
      join competitions c on c.id = s.competition_id
      join profiles p on p.id = s.user_id
      cross join lateral jsonb_array_elements(s.joker_effects) e
      join athletes a on a.id = (e ->> 'athlete_id')::uuid
      where s.league_id = p_league and e ->> 'kind' = 'personal_best' and e ->> 'by' = 'me'
        and (e ->> 'points')::int > 0), '[]'))
$$;
