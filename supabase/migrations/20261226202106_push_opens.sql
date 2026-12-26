-- #2106: how many notifications of a free send were opened, per send. Never who opened what.
--
-- Each device receives a random token with the notification. Only its hash is kept, with the send
-- (no player, no device, no date), and it is erased once used or 7 days after the send. The hashes
-- are stored in their own order, so that the order of the rows says nothing of the players' order.

alter table admin_pushes add column opened int not null default 0 check (opened >= 0);

create table admin_push_tokens (
  -- SHA-256 of the token, in hexadecimal.
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  push_id    uuid not null references admin_pushes(id) on delete cascade
);
create index on admin_push_tokens (push_id);
alter table admin_push_tokens enable row level security;
revoke all on admin_push_tokens from anon, authenticated;

-- The rate limit: refused calls in the current minute, all callers together (no address kept).
create table push_open_misses (
  only_row boolean primary key default true check (only_row),
  minute   timestamptz not null,
  misses   int not null
);
alter table push_open_misses enable row level security;
revoke all on push_open_misses from anon, authenticated;

-- Keeps the tokens of a run, before it sends: [{"ref": "push:<id>", "hash": "…"}].
create function private.admin_push_save_tokens(p_tokens jsonb) returns void
language sql security definer set search_path = public as $$
  insert into admin_push_tokens (token_hash, push_id)
  select t.hash, a.id
  from jsonb_to_recordset(p_tokens) as t(ref text, hash text)
  join admin_pushes a on 'push:' || a.id = t.ref
  order by t.hash
$$;
revoke execute on function private.admin_push_save_tokens(jsonb) from public, anon, authenticated;

-- A device reports that it opened a notification. Never says whether it counted. Past 300 refused
-- calls in a minute, nothing is looked up nor written until the next one: real openings are not
-- refused calls, so a send opened by everyone at once is counted in full.
create function record_push_open(p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_push uuid;
  v_minute timestamptz := date_trunc('minute', now());
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$'
     or exists (select 1 from push_open_misses m where m.minute = v_minute and m.misses >= 300) then
    return;
  end if;
  delete from admin_push_tokens t using admin_pushes a
  where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and a.id = t.push_id and a.send_at > now() - interval '7 days'
  returning t.push_id into v_push;
  if v_push is null then
    insert into push_open_misses as m (minute, misses) values (v_minute, 1)
    on conflict (only_row) do update
      set misses = case when m.minute = excluded.minute then m.misses + 1 else 1 end,
          minute = excluded.minute;
    return;
  end if;
  update admin_pushes set opened = opened + 1 where id = v_push;
end $$;
revoke execute on function record_push_open(text) from public, anon, authenticated;
grant execute on function record_push_open(text) to anon;

-- Erases the tokens never used, 7 days after the send.
create function private.purge_push_tokens() returns void
language sql security definer set search_path = public as $$
  delete from admin_push_tokens t using admin_pushes a
  where a.id = t.push_id and a.send_at <= now() - interval '7 days'
$$;
revoke execute on function private.purge_push_tokens() from public, anon, authenticated;

-- With the other cleanings, every 10 minutes. Rewritten from its current definition: a passage not
-- found stops the migration.
do $$
declare
  v_def text := pg_get_functiondef('private.cron_run(text)'::regprocedure);
  v_passage text := 'perform private.purge_job_runs();';
begin
  if (length(v_def) - length(replace(v_def, v_passage, ''))) / length(v_passage) <> 1 then
    raise exception 'passage not found once in private.cron_run';
  end if;
  execute replace(v_def, v_passage, v_passage || '
        perform private.purge_push_tokens();');
end $$;

-- As in 20261223020000_push_daily_cap.sql, with the openings.
drop function admin_pushes_history(int);
create function admin_pushes_history(p_limit int default 10)
returns table (id uuid, title text, message text, target text, test boolean, send_at timestamptz,
               cancelled boolean, received int, failed int, opened int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the sends' using errcode = '42501';
  end if;
  return query
    select a.id, a.title, a.message, a.target, a.test, a.send_at, a.cancelled_at is not null,
           (select count(*) from reminder_log l
            where l.kind = 'admin_push' and l.ref = 'push:' || a.id and not l.dropped)::int,
           a.failed, a.opened
    from admin_pushes a
    order by a.created_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 50);
end $$;
revoke execute on function admin_pushes_history(int) from public, anon;
grant execute on function admin_pushes_history(int) to authenticated;
