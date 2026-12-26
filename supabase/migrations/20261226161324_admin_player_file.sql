-- #1324: the player's file of the back-office (mock-up boards/1323), on a page of its own.
-- - admin_player_file reads what the list does not say: the latest predictions, the Manager teams,
--   the trophies, the reports and sanctions received, and what helps a player who asks for support.
--   Never the e-mail address, an IP address or a device, nor who reported;
-- - a suspension of 7 or 30 days shows in the list, its filter and its counter, as one for good;
-- - an account is deleted with a reason, kept in the Historique;
-- - « Bloquer » (admin_set_player_blocked) is gone: a suspension has a length and a reason (#2380).
-- Error codes: 42501 not an admin, P0002 unknown player (or an admin), 22023 invalid reason.

-- 1. The list. As in 20261226141323_admin_player_search.sql, but « Suspendus » follows
-- private.is_suspended, written here for all the players at once.
create or replace view private.player_filters as
  select p.id as user_id,
         p.id in (select r.user_id from private.player_reports r) as reported,
         p.blocked_at is not null
           or p.id in (select s.user_id from player_sanctions s
                       where s.kind = 'suspension' and s.lifted_at is null
                         and (s.ends_at is null or s.ends_at > now())) as blocked,
         p.created_at >= now() - interval '7 days' as fresh,
         p.id not in (select a from private.active_players(now() - interval '30 days', 'infinity') a)
           as idle,
         not exists (select 1 from predictions r where r.user_id = p.id) as no_prediction
  from profiles p;

-- `suspended`: cannot play now; `blocked`: suspended for good, so out of the rankings.
drop function admin_list_players(text, text, uuid, int, int);

create function admin_list_players(p_query text default '', p_filter text default 'all',
                                   p_player uuid default null, p_offset int default 0,
                                   p_limit int default null)
returns table (user_id uuid, pseudo text, bib_number smallint, bib_color text, blocked boolean,
               is_admin boolean, joined_at timestamptz, club text, points bigint,
               predictions bigint, leagues bigint, last_active_at timestamptz, reports bigint,
               rank bigint, total bigint, suspended boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_query text := left(btrim(coalesce(p_query, '')), 60);
begin
  if not is_admin() then
    raise exception 'only an admin lists players' using errcode = '42501';
  end if;
  if p_filter is null
     or p_filter not in ('all', 'reported', 'blocked', 'fresh', 'idle', 'no_prediction') then
    raise exception 'unknown filter' using errcode = '22023';
  end if;
  return query
  with page as materialized (
    select p.id, f.blocked as suspended, count(*) over () as total
    from profiles p
    join private.player_filters f on f.user_id = p.id
    where (p_player is null or p.id = p_player)
      and (v_query = '' or club_key_matches(club_search_key(p.pseudo), v_query))
      and case p_filter
            when 'reported' then f.reported
            when 'blocked' then f.blocked
            when 'fresh' then f.fresh
            when 'idle' then f.idle
            when 'no_prediction' then f.no_prediction
            else true
          end
    order by p.created_at desc, p.id
    offset greatest(coalesce(p_offset, 0), 0)
    limit case when p_limit is null then null else least(greatest(p_limit, 1), 1000) end
  ),
  totals as (
    select s.user_id, sum(s.points)::bigint as points
    from score_events s where s.event_id is not null
    group by s.user_id
  ),
  ranks as (
    select t.user_id, rank() over (order by t.points desc) as place
    from totals t join profiles q on q.id = t.user_id
    where q.blocked_at is null and t.points > 0
  )
  select p.id, p.pseudo, p.bib_number, p.bib_color, p.blocked_at is not null, p.is_admin,
         p.created_at, c.name, coalesce(t.points, 0),
         (select count(*) from predictions r where r.user_id = p.id),
         (select count(*) from league_members m where m.user_id = p.id),
         private.last_activity(p.id),
         (select count(*) from private.player_reports r where r.user_id = p.id),
         k.place, page.total, page.suspended
  from page
  join profiles p on p.id = page.id
  left join clubs c on c.id = p.club_id
  left join totals t on t.user_id = p.id
  left join ranks k on k.user_id = p.id
  order by p.created_at desc, p.id;
end $$;
revoke execute on function admin_list_players(text, text, uuid, int, int) from public, anon;
grant execute on function admin_list_players(text, text, uuid, int, int) to authenticated;

-- 2. The file. Null for an unknown player. The rank in a Manager league follows the rules of
-- src/domain/manager-championship.ts: its schedule and its complete scores are given, not the rank.
create function admin_player_file(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the file of a player' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'owned_leagues', (select coalesce(jsonb_agg(l.id), '[]') from leagues l
                        where l.owner_id = p.id),
      'predictions', (
        select coalesce(jsonb_agg(to_jsonb(r) order by r.at desc, r.created_at desc, r.event_id), '[]')
        from (select e.id as event_id, e.discipline, e.gender, c.name as competition,
                     greatest(pr.created_at, pr.updated_at) as at, pr.created_at, s.points
              from predictions pr
              join events e on e.id = pr.event_id
              join competitions c on c.id = e.competition_id
              left join score_events s on s.user_id = pr.user_id and s.event_id = pr.event_id
                                      and s.source = 'prediction'
              where pr.user_id = p.id
              order by at desc, pr.created_at desc, e.id limit 5) r),
      'manager_teams', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'league_id', l.id, 'name', l.name, 'is_owner', l.owner_id = p.id,
          'athletes', (select count(*) from manager_awards a
                       where a.league_id = l.id and a.user_id = p.id),
          'members', (select jsonb_agg(x.user_id order by x.joined_at, x.user_id)
                      from manager_members x where x.league_id = l.id),
          'matchdays', (select coalesce(jsonb_agg(jsonb_build_object('round', d.round,
                          'competitionId', d.competition_id, 'bonus', d.bonus)), '[]')
                        from manager_matchdays d where d.league_id = l.id),
          'fixtures', (select coalesce(jsonb_agg(jsonb_build_object('round', f.round,
                         'home', f.home_id, 'away', f.away_id)), '[]')
                       from manager_fixtures f where f.league_id = l.id),
          'scores', (select coalesce(jsonb_agg(jsonb_build_object(
                       'competitionId', s.competition_id, 'userId', s.user_id,
                       'total', s.total)), '[]')
                     from manager_scores s where s.league_id = l.id and s.complete)
        ) order by l.created_at desc, l.id), '[]')
        from manager_members m join manager_leagues l on l.id = m.league_id
        where m.user_id = p.id),
      'trophies', (
        select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'season', t.season,
                 'kind', t.kind, 'metal', t.metal, 'leagueName', t.league_name)
                 order by t.season desc, t.awarded_at desc, t.id), '[]')
        from trophies t where t.user_id = p.id),
      -- One line per league or reaction: how many players reported it, never which ones.
      'reports', (
        select coalesce(jsonb_agg(to_jsonb(r) order by r.last_at desc, r.id), '[]')
        from (select l.id, 'league' as kind, null::text as code, l.name as league,
                     count(*) as players, max(lr.created_at) as last_at
              from league_reports lr join leagues l on l.id = lr.league_id
              where l.owner_id = p.id
              group by l.id
              union all
              select mr.id, mr.kind, mr.code, l.name, count(*), max(rr.created_at)
              from moment_reaction_reports rr
              join moment_reactions mr on mr.id = rr.reaction_id
              join leagues l on l.id = mr.league_id
              where mr.user_id = p.id and rr.dismissed_at is null and mr.hidden_at is null
              group by mr.id, l.id) r),
      'sanctions', (
        select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind,
                 'reason', s.reason, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
                 'lifted', s.lifted_at is not null,
                 'running', s.kind = 'suspension' and s.lifted_at is null
                            and (s.ends_at is null or s.ends_at > now()))
                 order by s.starts_at desc, s.id), '[]')
        from player_sanctions s where s.user_id = p.id),
      'support', (
        select jsonb_build_object(
          'last_sign_in_at', u.last_sign_in_at,
          'email_confirmed', u.email_confirmed_at is not null,
          -- As isDemoEmail (src/domain/demo-player.ts): the address stays here.
          'demo', lower(btrim(u.email)) like '_%@example.test',
          'notified', exists (select 1 from push_subscriptions d where d.user_id = p.id),
          -- Null: never changed, the defaults of the app.
          'reminders', (select jsonb_build_object('forgotten', g.forgotten,
                          'eveningResults', g.evening_results, 'manager', g.manager,
                          'league', g.league, 'trashTalk', g.trash_talk,
                          'frenchtrack', g.frenchtrack)
                        from reminder_settings g where g.user_id = p.id))
        from auth.users u where u.id = p.id))
    from profiles p where p.id = p_user);
end $$;
revoke execute on function admin_player_file(uuid) from public, anon;
grant execute on function admin_player_file(uuid) to authenticated;

-- 3. Deleting asks for a reason, by the check of the sanctions.
drop function admin_delete_player(uuid);

create function admin_delete_player(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v profiles := private.sanctioned_player(p_user, p_reason);
begin
  perform private.log_admin_change('moderate_player', null,
    jsonb_build_object('player', p_user, 'pseudo', v.pseudo, 'action', 'delete'),
    null, null, false, p_reason);
  perform private.delete_account(p_user);
end $$;
revoke execute on function admin_delete_player(uuid, text) from public, anon;
grant execute on function admin_delete_player(uuid, text) to authenticated;

drop function admin_set_player_blocked(uuid, boolean);
