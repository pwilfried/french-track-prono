-- Two new Manager jokers (#1249, v0.34, mock-up « Nouveaux jokers » validated by the owner on
-- 29 Nov 2026). The common rule does not change: one card per head-to-head, each once in the
-- season (src/domain/manager-jokers.ts).
--
-- « Scout » (🔭): the card of a head-to-head, played before its lock. Once down it stays (the
-- player saw the lineup: no taking it back, no other card on the matchday). It shows the
-- opponent's lineup of now: their starters (names, family) and whether a captain is down; never
-- their other jokers (manager_scout_report(), which checks the card: without it nothing is read,
-- the policies of the lineups do not change). The opponent is told at once, family « Chambrage »
-- (private.scout_due(), read by private.reminder_due()).
--
-- « Transfert express » (🔄): played between two head-to-heads, never on one: the player lets go
-- an athlete of their team (what they paid comes back) and signs a free athlete of the league (at
-- their price). Once in the season, after the mercato, never while a head-to-head is running
-- (from its lock to its scores). Same checks as the mercato: the budget, a compliant team
-- (minimum size, quotas of each family; a team already short keeps its composition: an athlete
-- of the same family and sex), the primary discipline of the athlete. One transaction
-- (sign_manager_express_transfer()): the participant's row is locked first, so a double click or
-- a second tab waits and then finds the card played; the primary key of manager_awards stops an
-- athlete signed meanwhile by someone else. The athlete let go leaves the lineups still open and
-- the cards aimed at them there. The feed of the league tells the signing (`manager_feed`,
-- `transfers`). Until the seasons of v0.37 (#1225), « once in the season » is once in the league.
--
-- Error codes, besides those of 20261122150000_manager_jokers.sql: FT045 the transfer is not in
-- the hand; FT050 an athlete to let go outside the team, or one to sign outside the catalogue;
-- FT053 the team would not be compliant; FT057 « Scout » is down on the matchday (it cannot be
-- taken back nor replaced); FT058 no transfer now (mercato open, a head-to-head running); FT059
-- over the budget; FT060 the athlete to sign is not free.

insert into jokers (game, kind, position) values
  ('manager', 'scout', 7),
  ('manager', 'express_transfer', 8);

-- The Manager leagues already created get them too, as « Record perso » (#1250).
insert into manager_league_jokers (league_id, kind)
select l.id, j.kind from manager_leagues l
cross join (values ('scout'), ('express_transfer')) as j(kind)
on conflict do nothing;

-- « Transfert express » played: one per player and league (the card), never on a matchday.
create table manager_express_transfers (
  league_id  uuid not null,
  user_id    uuid not null,
  kind       text not null default 'express_transfer' check (kind = 'express_transfer'),
  out_id     uuid references athletes(id) on delete set null,
  in_id      uuid references athletes(id) on delete set null,
  -- What was paid for the athlete let go (given back), and the price of the one signed.
  out_amount int not null check (out_amount >= 0),
  in_amount  int not null check (in_amount >= 0),
  signed_at  timestamptz not null default now(),
  primary key (league_id, user_id),
  foreign key (league_id, user_id) references manager_members(league_id, user_id) on delete cascade,
  foreign key (league_id, kind) references manager_league_jokers(league_id, kind) on delete cascade
);
alter table manager_express_transfers enable row level security;
revoke insert, update, delete, truncate on manager_express_transfers from anon, authenticated;
-- The team changes in front of everyone: the participants of the league read every transfer.
create policy members_read on manager_express_transfers for select to authenticated
  using (is_manager_member(league_id) or is_admin());

-- True while a head-to-head of the league runs: a matchday locked whose scores are not there yet.
create function private.manager_duel_running(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from manager_matchdays md
    where md.league_id = p_league and md.competition_id is not null
      and private.manager_lineup_lock(md.competition_id) <= now()
      and not exists (select 1 from manager_scores s
                      where s.league_id = p_league and s.competition_id = md.competition_id))
$$;
revoke execute on function private.manager_duel_running(uuid) from public, anon, authenticated;

-- As in 20261129150000_manager_personal_best.sql; « Scout » has no target and, once down, stays:
-- no other card on its matchday (FT057). « Transfert express » is not played on a matchday.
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
  if p_kind = 'express_transfer' then
    raise exception 'the express transfer is not played on a matchday' using errcode = 'FT050';
  end if;
  if not exists (select 1 from manager_league_jokers where league_id = p_league and kind = p_kind)
     or exists (select 1 from manager_joker_plays
                where league_id = p_league and user_id = v_uid and kind = p_kind
                  and competition_id <> p_competition) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  if exists (select 1 from manager_joker_plays
             where league_id = p_league and user_id = v_uid and competition_id = p_competition
               and kind = 'scout') then
    raise exception 'the scout stays on the matchday' using errcode = 'FT057';
  end if;
  select d.home, d.opponent_id into v_home, v_opponent
  from private.manager_duel_side(p_league, p_competition, v_uid) d;
  if v_opponent is null then
    raise exception 'no head-to-head on this competition' using errcode = 'FT048';
  end if;
  if p_kind = 'home_advantage' and not v_home then
    raise exception 'the home advantage is played at home' using errcode = 'FT049';
  end if;

  if p_kind in ('coaching', 'home_advantage', 'scout') then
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

-- As in 20261122150000_manager_jokers.sql; « Scout » is never taken back (FT057).
create or replace function remove_manager_joker(p_league uuid, p_competition uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  if now() >= private.manager_lineup_lock(p_competition) then
    raise exception 'lineup locked: the competition has started' using errcode = 'FT023';
  end if;
  if exists (select 1 from manager_joker_plays
             where league_id = p_league and user_id = auth.uid()
               and competition_id = p_competition and kind = 'scout') then
    raise exception 'the scout stays on the matchday' using errcode = 'FT057';
  end if;
  delete from manager_joker_plays
  where league_id = p_league and user_id = auth.uid() and competition_id = p_competition;
end $$;

-- What « Scout » shows: the opponent's starters of now on the competition (name and Manager
-- family, in the order of their sheet), and whether their card of the matchday is « Capitaine ».
-- Only for the player who put « Scout » down on this head-to-head (FT045 otherwise).
create function manager_scout_report(p_league uuid, p_competition uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_opponent uuid;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  select d.opponent_id into v_opponent
  from private.manager_duel_side(p_league, p_competition, v_uid) d;
  if v_opponent is null
     or not exists (select 1 from manager_joker_plays
                    where league_id = p_league and user_id = v_uid
                      and competition_id = p_competition and kind = 'scout') then
    raise exception 'no scout on this head-to-head' using errcode = 'FT045';
  end if;
  return jsonb_build_object(
    'starters', coalesce((
      select jsonb_agg(jsonb_build_object(
               'athlete_id', a.id, 'name', a.name,
               'family', coalesce(private.manager_family(d.family), private.manager_family(t.family)))
             order by u.n)
      from manager_lineups l
      cross join lateral unnest(l.athlete_ids) with ordinality as u(athlete_id, n)
      join athletes a on a.id = u.athlete_id
      left join manager_lineup_entries e
        on e.league_id = l.league_id and e.competition_id = l.competition_id
       and e.user_id = l.user_id and e.athlete_id = u.athlete_id and e.role = 'starter'
      left join disciplines d on d.name = e.discipline
      left join private.manager_team(p_league, v_opponent) t on t.athlete_id = u.athlete_id
      where l.league_id = p_league and l.competition_id = p_competition
        and l.user_id = v_opponent), '[]'::jsonb),
    'captain', exists (select 1 from manager_joker_plays
                       where league_id = p_league and user_id = v_opponent
                         and competition_id = p_competition and kind = 'captain'));
end $$;
revoke execute on function manager_scout_report(uuid, uuid) from public, anon;
grant execute on function manager_scout_report(uuid, uuid) to authenticated;

-- Where « Transfert express » stands for the signed-in player: in the hand (`available`), played
-- (`used`, with the athletes), possible now (`open`: the mercato closed, no head-to-head running).
create function manager_express_transfer_state(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_done manager_express_transfers%rowtype;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  select * into v_done from manager_express_transfers
  where league_id = p_league and user_id = v_uid;
  return jsonb_build_object(
    'in_league', exists (select 1 from manager_league_jokers
                         where league_id = p_league and kind = 'express_transfer'),
    'used', v_done.user_id is not null,
    'out_id', v_done.out_id, 'in_id', v_done.in_id,
    'open', exists (select 1 from manager_leagues
                    where id = p_league and mercato_closed_at is not null)
            and not private.manager_duel_running(p_league));
end $$;
revoke execute on function manager_express_transfer_state(uuid) from public, anon;
grant execute on function manager_express_transfer_state(uuid) to authenticated;

-- The Manager family of an athlete, by their primary discipline.
create function private.manager_athlete_family(p_athlete uuid) returns text
language sql stable security definer set search_path = public as $$
  select private.manager_family(d.family)
  from athlete_disciplines ad
  join disciplines d on d.name = ad.discipline
  where ad.athlete_id = p_athlete and ad.is_primary
$$;
revoke execute on function private.manager_athlete_family(uuid) from public, anon, authenticated;

-- « Transfert express »: the caller lets go p_out (one of their team) and signs p_in (free in
-- the league), in one transaction.
create function sign_manager_express_transfer(p_league uuid, p_out uuid, p_in uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_rules jsonb;
  v_closed timestamptz;
  v_paid int;
  v_price int;
  v_round int;
  v_compliant boolean;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  -- A double click or a second tab waits here, then finds the card played.
  perform 1 from manager_members where league_id = p_league and user_id = v_uid for update;
  if not exists (select 1 from manager_league_jokers
                 where league_id = p_league and kind = 'express_transfer')
     or exists (select 1 from manager_express_transfers
                where league_id = p_league and user_id = v_uid) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  select rules, mercato_closed_at into v_rules, v_closed from manager_leagues where id = p_league;
  if v_closed is null or private.manager_duel_running(p_league) then
    raise exception 'no transfer now' using errcode = 'FT058';
  end if;
  select amount into v_paid from manager_awards
  where league_id = p_league and user_id = v_uid and athlete_id = p_out;
  if v_paid is null then
    raise exception 'the athlete let go is not in the team' using errcode = 'FT050';
  end if;
  -- As the catalogue: an athlete with a price, of a Manager family by their primary discipline.
  select a.manager_price into v_price
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  where a.id = p_in and a.manager_price is not null and a.kind = 'athlete'
    and a.gender in ('F', 'M') and private.manager_family(d.family) is not null;
  if v_price is null then
    raise exception 'the athlete signed is not in the catalogue' using errcode = 'FT050';
  end if;
  if exists (select 1 from manager_awards where league_id = p_league and athlete_id = p_in) then
    raise exception 'the athlete is not free' using errcode = 'FT060';
  end if;
  if private.manager_spent(p_league, v_uid) - v_paid + v_price
     > (v_rules ->> 'budget')::numeric::int then
    raise exception 'over the budget' using errcode = 'FT059';
  end if;

  v_compliant := private.manager_team_compliant(p_league, v_uid);
  select max(round) into v_round from manager_rounds where league_id = p_league;
  delete from manager_awards where league_id = p_league and athlete_id = p_out;
  begin
    insert into manager_awards (league_id, athlete_id, user_id, amount, round)
    values (p_league, p_in, v_uid, v_price, v_round);
  exception when unique_violation then
    -- Signed by someone else in the meantime.
    raise exception 'the athlete is not free' using errcode = 'FT060';
  end;
  -- A compliant team stays so; a team already short keeps its composition (same family and sex).
  if (v_compliant and not private.manager_team_compliant(p_league, v_uid))
     or (not v_compliant
         and (private.manager_athlete_family(p_out) is distinct from
                private.manager_athlete_family(p_in)
              or (select gender from athletes where id = p_out)
                 is distinct from (select gender from athletes where id = p_in))) then
    raise exception 'team not compliant' using errcode = 'FT053';
  end if;
  insert into manager_express_transfers (league_id, user_id, out_id, in_id, out_amount, in_amount)
  values (p_league, v_uid, p_out, p_in, v_paid, v_price);

  -- The athlete let go leaves the lineups still open, and the cards aimed at them there go back
  -- to the hand.
  update manager_lineup_entries set substitute_id = null
  where league_id = p_league and user_id = v_uid and substitute_id = p_out
    and now() < private.manager_lineup_lock(competition_id);
  delete from manager_lineup_entries
  where league_id = p_league and user_id = v_uid and athlete_id = p_out
    and now() < private.manager_lineup_lock(competition_id);
  update manager_lineups set athlete_ids = array_remove(athlete_ids, p_out)
  where league_id = p_league and user_id = v_uid and p_out = any (athlete_ids)
    and now() < private.manager_lineup_lock(competition_id);
  delete from manager_joker_plays
  where league_id = p_league and user_id = v_uid and athlete_id = p_out
    and kind in ('captain', 'extended_bench', 'personal_best')
    and now() < private.manager_lineup_lock(competition_id);
end $$;
revoke execute on function sign_manager_express_transfer(uuid, uuid, uuid) from public, anon;
grant execute on function sign_manager_express_transfer(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- « Y'a un scout dans les tribunes 🔭 »: the opponent of a « Scout » is told at once, family
-- « Chambrage » (reminder_settings.trash_talk), before the lock only, once per card.

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout'));

create function private.scout_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select d.opponent_id, 'scout'::text, (jp.played_at at time zone 'Europe/Paris')::date,
    jp.league_id || ':' || jp.competition_id || ':' || jp.user_id,
    jsonb_build_object('league_id', jp.league_id, 'league_name', l.name, 'pseudo', sp.pseudo,
                       'competition_slug', c.slug,
                       'lock_at', private.manager_lineup_lock(jp.competition_id))
  from manager_joker_plays jp
  join manager_leagues l on l.id = jp.league_id
  join competitions c on c.id = jp.competition_id
  join profiles sp on sp.id = jp.user_id
  cross join lateral private.manager_duel_side(jp.league_id, jp.competition_id, jp.user_id) d
  join profiles p on p.id = d.opponent_id
  left join reminder_settings r on r.user_id = d.opponent_id
  where jp.kind = 'scout'
    and jp.played_at > p_now - interval '24 hours' and jp.played_at <= p_now
    and private.manager_lineup_lock(jp.competition_id) > p_now
    and p.blocked_at is null and sp.blocked_at is null
    and coalesce(r.trash_talk, true)
    and exists (select 1 from push_subscriptions s where s.user_id = d.opponent_id)
    and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
    and not exists (select 1 from reminder_log g
                    where g.user_id = d.opponent_id and g.kind = 'scout'
                      and g.ref = jp.league_id || ':' || jp.competition_id || ':' || jp.user_id)
$$;
revoke execute on function private.scout_due(timestamptz) from public, anon, authenticated;

-- As in 20261123110000_trophy_announcements.sql, with « Scout ».
create or replace function private.reminder_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.kind, p.evening, ''::text, p.payload, p.devices
  from private.prediction_reminder_due(p_now) p
  union all
  select m.user_id, m.kind, m.evening::text, m.ref, m.payload,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
     from push_subscriptions s where s.user_id = m.user_id)
  from (select * from private.manager_reminder_due(p_now)
        union all
        select * from private.moment_reaction_due(p_now)
        union all
        select * from private.mercato_reveal_due(p_now)
        union all
        select * from private.trash_talk_due(p_now)
        union all
        select * from private.trophy_due(p_now)
        union all
        select * from private.scout_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- As in 20261129150000_manager_personal_best.sql, with the signings of « Transfert express ».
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
        and (e ->> 'points')::int > 0), '[]'),
    -- « Transfert express » (#1249): the athlete signed, the one let go.
    'transfers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'signed_at', t.signed_at, 'athlete', ai.name, 'released', ao.name,
               'user_id', t.user_id, 'pseudo', p.pseudo, 'bib_number', p.bib_number,
               'bib_color', p.bib_color)
             order by t.signed_at, t.user_id)
      from manager_express_transfers t
      join profiles p on p.id = t.user_id
      left join athletes ai on ai.id = t.in_id
      left join athletes ao on ao.id = t.out_id
      where t.league_id = p_league
        and (t.user_id = auth.uid() or not is_blocked(t.user_id))), '[]'))
$$;
