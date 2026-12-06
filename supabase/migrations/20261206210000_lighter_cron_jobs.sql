-- #1410: the every-minute pg_cron jobs saturated the free pre-production database on 6 Dec. 2026
-- (runs up to 105 s, 118 runs failed in « job startup timeout » and piled up). Decision:
-- docs/decisions/taches-cron.md.
--   - Each job goes through private.cron_run(job): one run at a time, a run that finds the
--     previous one still going ends at once (pg_try_advisory_xact_lock, released with the
--     transaction, so a crashed run never blocks the next one).
--   - Each function ends at once when there is nothing to do, by a short indexed read.
--   - The cron history is no longer purged by the push job, every minute, in one delete (cancelled
--     by the timeout on 6 Dec.): a job of its own deletes it in small batches.
--   - manager-lineup-carry-over runs every 5 minutes; push-notifications and manager-rounds stay
--     at the minute (reminders an hour before a lock, bidding rounds closed on time).

-- Indexes for the reads of the jobs and of private.reminder_due().
create index if not exists events_competition_lock_idx on events (competition_id, lock_at);
create index if not exists events_lock_at_idx on events (lock_at);
create index if not exists events_paris_day_idx
  on events (((starts_at at time zone 'Europe/Paris')::date));
create index if not exists score_events_event_prediction_idx
  on score_events (event_id) where source = 'prediction';
create index if not exists manager_rounds_closed_at_idx on manager_rounds (closed_at);
create index if not exists trophy_news_created_at_idx on trophy_news (created_at);
create index if not exists manager_joker_plays_played_at_idx on manager_joker_plays (played_at);
create index if not exists suggestions_done_at_idx on suggestions (done_at)
  where done_at is not null;
create index if not exists manager_leagues_mercato_running_idx
  on manager_leagues (mercato_opened_at, mercato_starts_at) where mercato_closed_at is null;

-- Calls the Edge Function (asynchronously, through pg_net). Every notification goes to a device:
-- without any, nothing is called. The cron history is purged by its own job now.
create or replace function private.push_notifications_call() returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from push_subscriptions) then
    return null;
  end if;
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'push_notifications_url';
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'push_notifications_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end $$;

-- As in 20261129110000_manager_open_ended_mercato.sql; ends at once when no mercato is due to
-- open nor running.
create or replace function private.close_manager_rounds() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_closed int := 0;
begin
  if not exists (select 1 from manager_leagues
                 where mercato_closed_at is null
                   and (mercato_opened_at <= now()
                        or (mercato_opened_at is null and mercato_starts_at <= now()))) then
    return 0;
  end if;
  perform private.open_manager_mercatos();
  for v_league in
    select * from manager_leagues
    where mercato_opened_at <= now() and mercato_closed_at is null
    order by id
  loop
    perform 1 from manager_members where league_id = v_league.id order by user_id for update;
    v_closed := v_closed + private.close_league_rounds(v_league.id);
    if exists (select 1 from manager_leagues where id = v_league.id and mercato_closed_at is null)
       and private.manager_mercato_deadline(v_league.id) <= now() then
      perform private.finish_manager_mercato(v_league.id);
    end if;
  end loop;
  return v_closed;
end $$;

-- As in 20261116140000_manager_lineup_carry_over.sql; the pairs not carried over yet are read
-- first (primary key of manager_lineup_carry_overs), the lock time only for them (index on
-- events (competition_id, lock_at)), so a run with nothing to carry over reads almost nothing.
create or replace function private.manager_carry_over_lineups(p_now timestamptz default now())
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_pair record;
  v_copied int := 0;
begin
  for v_pair in
    with pending as materialized (
      select l.id as league_id, e.id as competition_id
      from manager_leagues l
      cross join lateral unnest(l.competition_ids) as e(id)
      where l.mercato_closed_at is not null
        and not exists (select 1 from manager_lineup_carry_overs o
                        where o.league_id = l.id and o.competition_id = e.id)
    )
    select p.league_id, p.competition_id
    from pending p
    join competitions c on c.id = p.competition_id
    cross join lateral (select private.manager_lineup_lock(p.competition_id) as lock_at) k
    where p_now >= k.lock_at
    order by k.lock_at
  loop
    select v_copied + count(*) filter (where private.manager_carry_over_lineup(
             v_pair.league_id, v_pair.competition_id, m.user_id))
    into v_copied
    from manager_members m
    where m.league_id = v_pair.league_id;
    insert into manager_lineup_carry_overs (league_id, competition_id)
    values (v_pair.league_id, v_pair.competition_id);
  end loop;
  return v_copied;
end $$;

-- Deletes the cron history older than 7 days, p_batch rows at most (the oldest first, by the
-- primary key); how many rows were deleted.
create function private.purge_cron_history(p_batch int default 1000) returns int
language plpgsql security definer set search_path = public as $$
declare v_deleted int;
begin
  delete from cron.job_run_details
  where runid in (select d.runid from cron.job_run_details d
                  where coalesce(d.end_time, d.start_time) < now() - interval '7 days'
                  order by d.runid
                  limit p_batch);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;

-- Runs a cron job unless its previous run is still going: 'done', or 'busy' (nothing done).
create function private.cron_run(p_job text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not pg_try_advisory_xact_lock(hashtext('cron:' || p_job)) then
    return 'busy';
  end if;
  case p_job
    when 'push-notifications' then perform private.push_notifications_call();
    when 'manager-rounds' then perform private.close_manager_rounds();
    when 'manager-lineup-carry-over' then perform private.manager_carry_over_lineups();
    when 'cron-history-purge' then perform private.purge_cron_history();
  end case;
  return 'done';
end $$;

revoke execute on function private.purge_cron_history(int) from public, anon, authenticated;
revoke execute on function private.cron_run(text) from public, anon, authenticated;

-- Running the migration again replaces the jobs instead of adding more.
select cron.unschedule(jobid) from cron.job
where jobname in ('push-notifications', 'manager-rounds', 'manager-lineup-carry-over',
                  'cron-history-purge');
select cron.schedule('push-notifications', '* * * * *',
                     $$select private.cron_run('push-notifications')$$);
select cron.schedule('manager-rounds', '* * * * *', $$select private.cron_run('manager-rounds')$$);
select cron.schedule('manager-lineup-carry-over', '*/5 * * * *',
                     $$select private.cron_run('manager-lineup-carry-over')$$);
select cron.schedule('cron-history-purge', '*/10 * * * *',
                     $$select private.cron_run('cron-history-purge')$$);
