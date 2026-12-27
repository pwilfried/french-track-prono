-- pgTAP: how many notifications of a free send were opened (#2106). One random token per device
-- and per send, kept as a hash with the send only, erased once used or after 7 days. A call
-- without a valid token counts nothing and does not say why. Rolled back at the end.
begin;
select plan(21);

insert into auth.users (id, email) values
  ('ad210600-0000-0000-0000-000000000001', 'admin-push-opens@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('ad210600-0000-0000-0000-000000000001', 'Admin Ouvertures', now(), true);
insert into admin_pushes (id, created_by, title, message, link, target, send_at) values
  ('ad210600-0000-0000-0000-0000000000aa', 'ad210600-0000-0000-0000-000000000001',
   'Finale ce soir', 'Pronos avant 21 h', '/competitions', 'all', now() - interval '1 minute'),
  ('ad210600-0000-0000-0000-0000000000bb', 'ad210600-0000-0000-0000-000000000001',
   'Finale passée', 'Pronos fermés', '/competitions', 'all', now() - interval '8 days');

-- Another test may have had calls refused in this same minute.
delete from push_open_misses;

-- The token of device n, and what the sender stores of it: its hash and the send.
create function pg_temp.token(n int) returns text language sql immutable as $$
  select lpad(to_hex(n), 64, '0')
$$;
grant execute on function pg_temp.token(int) to anon;
create function pg_temp.stored(n int, p_ref text) returns jsonb language sql immutable as $$
  select jsonb_build_object('ref', p_ref,
    'hash', encode(sha256(convert_to(pg_temp.token(n), 'UTF8')), 'hex'))
$$;
create function pg_temp.opened(p_id text) returns int language sql stable as $$
  select opened from admin_pushes where id = p_id::uuid
$$;

select private.admin_push_save_tokens(jsonb_build_array(
  pg_temp.stored(1, 'push:ad210600-0000-0000-0000-0000000000aa'),
  pg_temp.stored(2, 'push:ad210600-0000-0000-0000-0000000000aa'),
  pg_temp.stored(3, 'push:ad210600-0000-0000-0000-0000000000aa'),
  pg_temp.stored(4, 'push:ad210600-0000-0000-0000-0000000000bb'),
  pg_temp.stored(5, 'push:ad210600-0000-0000-0000-0000000000ff')));
select is((select count(*)::int from admin_push_tokens), 4,
  'one token is kept per device; one for a send that does not exist is not');

-- Anonymous by construction.
select is((select array_agg(attname::text order by attname) from pg_attribute
           where attrelid = 'admin_push_tokens'::regclass and attnum > 0 and not attisdropped),
  array['push_id', 'token_hash'], 'a token is kept with the send only: no player, no device, no date');
select is_empty($$select 1 from admin_push_tokens where token_hash like '0000000%'$$,
  'the token itself is not kept, only its hash');

-- Rights.
select ok(not has_table_privilege('anon', 'admin_push_tokens', 'select')
          and not has_table_privilege('authenticated', 'admin_push_tokens', 'select')
          and not has_table_privilege('anon', 'push_open_misses', 'select')
          and not has_table_privilege('authenticated', 'push_open_misses', 'select'),
  'nobody reads the tokens nor the refused calls');
select ok(not has_function_privilege('anon', 'private.admin_push_save_tokens(jsonb)', 'execute')
          and not has_function_privilege('authenticated', 'private.admin_push_save_tokens(jsonb)', 'execute')
          and not has_function_privilege('anon', 'private.purge_push_tokens()', 'execute')
          and not has_function_privilege('authenticated', 'private.purge_push_tokens()', 'execute'),
  'nobody makes a token from the app');
select ok(has_function_privilege('anon', 'record_push_open(text)', 'execute')
          and not has_function_privilege('authenticated', 'record_push_open(text)', 'execute'),
  'an opening is reported without identity only');

-- An opening counts once per device.
set local role anon;
select lives_ok($$select record_push_open(pg_temp.token(1))$$, 'a device reports the opening');
select lives_ok($$select record_push_open(pg_temp.token(1))$$, 'a token used twice raises nothing');
reset role;
select is(pg_temp.opened('ad210600-0000-0000-0000-0000000000aa'), 1, 'and counts once');
select is((select count(*)::int from admin_push_tokens), 3, 'the token is erased once used');
set local role anon;
select record_push_open(pg_temp.token(2));
reset role;
select is(pg_temp.opened('ad210600-0000-0000-0000-0000000000aa'), 2, 'another device counts too');

-- No valid token: nothing counted, no reason given.
set local role anon;
select lives_ok($$select record_push_open(t) from (values (null), (''), ('x'), (repeat('z', 64)),
  (repeat('a', 100000)), (pg_temp.token(99)), (pg_temp.token(4))) v(t)$$,
  'an empty, malformed, unknown or expired token raises nothing');
reset role;
select is((select sum(opened)::int from admin_pushes where id::text like 'ad210600%'), 2,
  'and counts nothing, 7 days after the send included');

select is((select misses from push_open_misses), 3,
  'a malformed call does not even count in the limit: only the used, unknown and expired tokens');

-- Rate limit: past 300 refused calls in a minute, nothing is looked up until the next minute.
update push_open_misses set minute = date_trunc('minute', now()), misses = 299;
set local role anon;
select record_push_open(pg_temp.token(98));
select record_push_open(pg_temp.token(3));
reset role;
select is(pg_temp.opened('ad210600-0000-0000-0000-0000000000aa'), 2,
  'past the limit of refused calls, no call is looked up');
update push_open_misses set minute = minute - interval '1 minute';
set local role anon;
select record_push_open(pg_temp.token(3));
reset role;
select is(pg_temp.opened('ad210600-0000-0000-0000-0000000000aa'), 3, 'the next minute, it counts again');

-- Tokens never used are erased after 7 days, by the cleaning job.
select private.admin_push_save_tokens(jsonb_build_array(
  pg_temp.stored(6, 'push:ad210600-0000-0000-0000-0000000000aa')));
select is(private.cron_run('cron-history-purge'), 'done', 'the cleaning job runs');
select is((select array_agg(push_id::text) from admin_push_tokens),
  array['ad210600-0000-0000-0000-0000000000aa'], 'only the tokens of the last 7 days stay');

-- The admin reads a total per send.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad210600-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select opened from admin_pushes_history(50) where id = 'ad210600-0000-0000-0000-0000000000aa'),
  3, 'the admin reads how many were opened');
reset role;
select ok(not has_function_privilege('anon', 'admin_pushes_history(int)', 'execute'),
  'a visitor cannot read the sends');

-- A send removed takes its tokens with it.
delete from admin_pushes where id = 'ad210600-0000-0000-0000-0000000000aa';
select is((select count(*)::int from admin_push_tokens), 0, 'a deleted send leaves no token');

select * from finish();
rollback;
