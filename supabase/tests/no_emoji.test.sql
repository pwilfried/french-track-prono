-- pgTAP: the database serves no emoji (#1851). The icons of the badges and of the leagues are
-- gone, and no function nor column default of the public schema writes one. ✓ and ✕ are signs.
begin;
select plan(7);

select hasnt_column('public', 'badges', 'emoji', 'the badges have no emoji icon');
select hasnt_column('public', 'leagues', 'emoji', 'the leagues have no emoji icon');

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and translate(p.prosrc, '✓✕', '') ~ '[\U0001F000-\U0001FAFF☀-➿️]'),
  null,
  'no function of the public schema writes an emoji');

select is(
  (select array_agg(c.table_name || '.' || c.column_name order by c.table_name, c.column_name)
   from information_schema.columns c
   where c.table_schema = 'public'
     and c.column_default ~ '[\U0001F000-\U0001FAFF☀-➿️]'),
  null,
  'no column of the public schema defaults to an emoji');

select is(
  (select count(*)::int from badges
   where (label || description) ~ '[\U0001F000-\U0001FAFF☀-➿️]'),
  0,
  'no badge is named with an emoji');

select ok(not has_function_privilege('anon', 'admin_list_leagues()', 'execute'),
  'a visitor cannot list the leagues');
select ok(has_function_privilege('authenticated', 'admin_list_leagues()', 'execute'),
  'a signed-in player may call the list, which checks the admin');

select * from finish();
rollback;
