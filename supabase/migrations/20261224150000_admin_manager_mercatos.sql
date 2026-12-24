-- #1314: the back-office Manager › Mercatos tab. The admin sees the mercatos under way and the
-- rounds stuck (ended more than 5 minutes ago, not closed: the pg_cron job passes every minute),
-- and reruns the closing of one league through the same function as the job.
-- Secrecy (#1606): no amount, no number of bids per player. A participant is only "bid" (holds
-- at least one bid), "not_yet" or "done" (closed their mercato). The admin plays too, so the
-- page never reads manager_bids.
-- Error codes: 42501 not an admin, P0002 unknown league.

create function admin_manager_mercato_members(p_league uuid)
returns table (user_id uuid, pseudo text, status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the mercatos' using errcode = '42501';
  end if;
  return query
  select m.user_id, p.pseudo,
         case when m.mercato_done_at is not null then 'done'
              when exists (select 1 from manager_bids b
                           where b.league_id = m.league_id and b.user_id = m.user_id)
                then 'bid'
              else 'not_yet' end
  from manager_members m
  join profiles p on p.id = m.user_id
  where m.league_id = p_league
  order by p.pseudo;
end $$;
revoke execute on function admin_manager_mercato_members(uuid) from public, anon;
grant execute on function admin_manager_mercato_members(uuid) to authenticated;

-- Reruns the closing of a league: what private.close_manager_rounds() does for each league, for
-- this one only. Nothing is due: nothing changes, so a second run closes nothing. A failure rolls
-- back the whole call (one transaction), the league stays as it was. Returns the rounds closed.
create function admin_rerun_manager_round(p_league uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_closed int := 0;
begin
  if not is_admin() then
    raise exception 'only an admin reruns a round' using errcode = '42501';
  end if;
  select * into v_league from manager_leagues where id = p_league;
  if not found then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if v_league.mercato_opened_at is not null and v_league.mercato_opened_at <= now()
     and v_league.mercato_closed_at is null then
    perform 1 from manager_members where league_id = p_league order by user_id for update;
    v_closed := private.close_league_rounds(p_league);
    if exists (select 1 from manager_leagues where id = p_league and mercato_closed_at is null)
       and private.manager_mercato_deadline(p_league) <= now() then
      perform private.finish_manager_mercato(p_league);
    end if;
  end if;
  perform private.log_admin_action('moderate_league', null,
    jsonb_build_object('game', 'manager', 'league', p_league, 'action', 'rerun_round',
                       'closed', v_closed));
  return v_closed;
end $$;
revoke execute on function admin_rerun_manager_round(uuid) from public, anon;
grant execute on function admin_rerun_manager_round(uuid) to authenticated;
