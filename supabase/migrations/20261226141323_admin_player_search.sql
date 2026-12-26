-- #1323: the back-office « Joueurs » reads its list in the database, a page at a time, with the
-- search, the filters and their counters; and an admin finds a player by their exact e-mail address
-- to help them sign in, a search that always leaves a line in the log.

-- 1. The reports a player received that still wait: those of the leagues they created, and of their
-- reactions still shown.
create view private.player_reports as
  select l.owner_id as user_id, l.id as league_id, null::uuid as reaction_id
  from league_reports lr join leagues l on l.id = lr.league_id
  union all
  select r.user_id, null, r.id
  from moment_reaction_reports rr join moment_reactions r on r.id = rr.reaction_id
  where rr.dismissed_at is null and r.hidden_at is null;
revoke all on private.player_reports from public, anon, authenticated;

-- 2. The filters of the list, read by the list and by its counters, so that they agree. A player is
-- idle when private.active_players finds nothing of theirs for 30 days.
create view private.player_filters as
  select p.id as user_id,
         p.id in (select r.user_id from private.player_reports r) as reported,
         p.blocked_at is not null as blocked,
         p.created_at >= now() - interval '7 days' as fresh,
         p.id not in (select a from private.active_players(now() - interval '30 days', 'infinity') a)
           as idle,
         not exists (select 1 from predictions r where r.user_id = p.id) as no_prediction
  from profiles p;
revoke all on private.player_filters from public, anon, authenticated;

-- 3. The list, the newest first. `p_query` is searched in the pseudo only, never in the address,
-- with the rule of the clubs (words in any order, without accents or case). Called without argument
-- it still gives every player, as the app deployed before this migration expects. `rank` is the
-- place in the general ranking, null for a blocked player or one without points; `total` counts the
-- players of the search and filter, whatever the page.
drop function admin_list_players();

create function admin_list_players(p_query text default '', p_filter text default 'all',
                                   p_player uuid default null, p_offset int default 0,
                                   p_limit int default null)
returns table (user_id uuid, pseudo text, bib_number smallint, bib_color text, blocked boolean,
               is_admin boolean, joined_at timestamptz, club text, points bigint,
               predictions bigint, leagues bigint, last_active_at timestamptz, reports bigint,
               rank bigint, total bigint)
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
    select p.id, count(*) over () as total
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
         k.place, page.total
  from page
  join profiles p on p.id = page.id
  left join clubs c on c.id = p.club_id
  left join totals t on t.user_id = p.id
  left join ranks k on k.user_id = p.id
  order by p.created_at desc, p.id;
end $$;
revoke execute on function admin_list_players(text, text, uuid, int, int) from public, anon;
grant execute on function admin_list_players(text, text, uuid, int, int) to authenticated;

-- 4. The counters of the page: one per filter, the players active this week, and what waits in the
-- reports (one per league or reaction, however many players reported it).
create function admin_player_counts()
returns table (total bigint, active_week bigint, reported bigint, blocked bigint, fresh bigint,
               idle bigint, no_prediction bigint, to_handle bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin counts players' using errcode = '42501';
  end if;
  return query
  select count(*),
         (select count(*) from private.active_players(now() - interval '7 days', 'infinity')),
         count(*) filter (where f.reported), count(*) filter (where f.blocked),
         count(*) filter (where f.fresh), count(*) filter (where f.idle),
         count(*) filter (where f.no_prediction),
         (select count(distinct coalesce(r.league_id, r.reaction_id)) from private.player_reports r)
  from private.player_filters f;
end $$;
revoke execute on function admin_player_counts() from public, anon;
grant execute on function admin_player_counts() to authenticated;

-- 5. The search by e-mail: the whole address, whatever its case, or nobody. The function writes the
-- line of the log itself, so that no search goes without a trace: the player found, never the
-- address typed. Ten searches a minute per admin, counted in the log; the lock keeps parallel calls
-- from slipping past the count.
create function admin_find_player_by_email(p_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_player uuid;
  v_pseudo text;
begin
  if not is_admin() then
    raise exception 'only an admin searches by e-mail' using errcode = '42501';
  end if;
  if length(v_email) > 254 then
    raise exception 'address too long' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('search_email:' || coalesce(auth.uid()::text, ''), 0));
  if (select count(*) from admin_actions
      where action = 'search_email' and admin_id is not distinct from auth.uid()
        and at > now() - interval '1 minute') >= 10 then
    raise exception 'too many searches' using errcode = 'FT129';
  end if;
  select p.id, p.pseudo into v_player, v_pseudo
  from auth.users u join profiles p on p.id = u.id
  where v_email <> '' and lower(u.email) = v_email
  order by p.created_at, p.id limit 1;
  perform private.log_admin_change('search_email', null,
    case when v_player is null then '{"found": false}'
         else jsonb_build_object('player', v_player, 'pseudo', v_pseudo) end,
    null, null, false);
  return v_player;
end $$;
revoke execute on function admin_find_player_by_email(text) from public, anon;
grant execute on function admin_find_player_by_email(text) to authenticated;

-- 6. As in 20261206230000, without the e-mail search: only the function above writes it.
create or replace function admin_log_security_event(p_action text, p_detail jsonb default '{}')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin writes a security event' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('admin_sign_in', 'export_personal_data')
     or jsonb_typeof(coalesce(p_detail, '{}')) <> 'object'
     or octet_length(coalesce(p_detail, '{}')::text) > 1000 then
    raise exception 'invalid security event' using errcode = '22023';
  end if;
  perform private.log_admin_change(p_action, null, coalesce(p_detail, '{}'), null, null, false);
end $$;
