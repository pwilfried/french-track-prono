-- #1262 (v0.34): « Sabotage » and « Miroir » told to the players (mock-up « Nouveaux jokers »
-- validated by the owner on 29 Nov 2026).
--
-- - The feed of the league gets three moments, found in TypeScript with the points of the league's
--   ranking (src/domain/league-jokers.ts, `leagueJokerEffects`) and published by the admin's
--   computation of points: who sabotaged whom (the target's points before and after), a mirror
--   (the leader copied, their points, the player's), and a sabotage that missed, which only its
--   author reads.
-- - At the lock, the target of a sabotage that hit is told, family « Chambrage »
--   (reminder_settings.trash_talk), without the name of the saboteur: it falls with the results.
--   Once per (league, event, target). Nothing for a sabotage that missed.

-- ---------------------------------------------------------------------------------------------
-- The moments.

alter table league_moments drop constraint league_moments_kind_check;
alter table league_moments add constraint league_moments_kind_check
  check (kind in ('perfect_podium', 'new_leader', 'duel_result', 'mercato_win', 'badge', 'streak',
                  'trophy', 'member_left', 'sabotage', 'mirror', 'sabotage_missed'));

-- A member reads the moments of their leagues; a sabotage that missed, its author only.
drop policy members_read on league_moments;
create policy members_read on league_moments for select to authenticated
  using (is_league_member(league_id) and (kind <> 'sabotage_missed' or user_id = auth.uid()));

-- As in 20261115040000_moment_reactions.sql: a moment a member cannot read cannot be reacted to.
create or replace function private.check_moment_member(p_league uuid, p_key text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_league_member(p_league) then
    raise exception 'only a member reacts' using errcode = '42501';
  end if;
  if not exists (select 1 from league_moments
                 where league_id = p_league and key = p_key
                   and (kind <> 'sabotage_missed' or user_id = auth.uid())) then
    raise exception 'unknown moment' using errcode = 'P0002';
  end if;
end $$;

-- As in 20261129130000_league_departures.sql, with the target of each sabotage and when it was put
-- down: the first one on a member counts, the next ones miss.
create or replace function admin_moment_leagues(p_competition text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin publishes the moments' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id,
      'competitions', (select jsonb_agg(jsonb_build_object('slug', c.slug, 'added_at', lc.added_at))
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'families', (select coalesce(jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)), '[]')
                   from league_families f where f.league_id = l.id),
      'members', private.league_member_periods(l.id),
      'jokers', (select coalesce(jsonb_agg(jsonb_build_object('user_id', jp.user_id,
                                                              'event_id', jp.event_id,
                                                              'kind', jp.kind,
                                                              'target_id', jp.target_id,
                                                              'played_at', jp.played_at)), '[]')
                 from league_joker_plays jp where jp.league_id = l.id)))
    from leagues l
    where exists (select 1 from league_competitions lc join competitions c on c.id = lc.competition_id
                  where lc.league_id = l.id and c.slug = p_competition)), '[]');
end $$;

-- ---------------------------------------------------------------------------------------------
-- « Boum. T'as été saboté 💣 »: the target of a sabotage that hit, once the event is locked.

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged'));

create function private.sabotaged_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select jp.target_id, 'sabotaged'::text, (e.lock_at at time zone 'Europe/Paris')::date,
    jp.league_id || ':' || jp.event_id || ':' || jp.target_id,
    -- Never the saboteur: their name falls with the results, in the feed.
    jsonb_build_object('league_id', jp.league_id, 'league_name', l.name,
                       'event', jsonb_build_object('slug', e.slug, 'discipline', e.discipline,
                                                   'gender', e.gender))
  from league_joker_plays jp
  join events e on e.id = jp.event_id
  join leagues l on l.id = jp.league_id
  join profiles p on p.id = jp.target_id
  left join reminder_settings r on r.user_id = jp.target_id
  where jp.kind = 'sabotage'
    and e.lock_at <= p_now and e.lock_at > p_now - interval '24 hours'
    and not private.sabotage_missed(jp.league_id, jp.user_id, jp.event_id)
    and exists (select 1 from league_members m
                where m.league_id = jp.league_id and m.user_id = jp.target_id)
    and p.blocked_at is null
    and coalesce(r.trash_talk, true)
    and exists (select 1 from push_subscriptions s where s.user_id = jp.target_id)
    and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
    and not exists (select 1 from reminder_log g
                    where g.user_id = jp.target_id and g.kind = 'sabotaged'
                      and g.ref = jp.league_id || ':' || jp.event_id || ':' || jp.target_id)
$$;
revoke execute on function private.sabotaged_due(timestamptz) from public, anon, authenticated;

-- As in 20261129170000_manager_scout_express_transfer.sql, with « Sabotage ».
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
        select * from private.scout_due(p_now)
        union all
        select * from private.sabotaged_due(p_now)) m
  order by 1, 2, 3, 4
$$;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
