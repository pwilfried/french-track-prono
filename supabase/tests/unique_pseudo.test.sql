-- pgTAP: two players cannot carry the same pseudo written otherwise: capitals, accents and
-- separators do not make another one (#3031).
-- Players: 1 admin and « Méthodique3031 », 2 another player, 3 signing up.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(11);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('30310000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated')::text, true)
$$;
create function pg_temp.becomes(p_n int, p_pseudo text) returns void language sql as $$
  update public.profiles set pseudo = p_pseudo where id = pg_temp.p(p_n)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int), pg_temp.becomes(int, text)
  to authenticated, service_role;

insert into auth.users (id, email)
select pg_temp.p(n), 'unique' || n || '-3031@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  (pg_temp.p(1), 'Méthodique3031', now(), true),
  (pg_temp.p(2), 'Rapide3031', now(), false);

-- 1. Changing a pseudo -----------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(2);
select throws_ok($$select pg_temp.becomes(2, 'Methodique3031')$$, '23505', null,
  'the pseudo of another player without its accent is taken');
select throws_ok($$select pg_temp.becomes(2, U&'Me\0301thodique3031')$$, 'FT013', null,
  'an accent apart is refused before that');
select throws_ok($$select pg_temp.becomes(2, 'méthodique3031')$$, '23505', null,
  'with another capital');
select throws_ok($$select pg_temp.becomes(2, 'Methodique_3031')$$, '23505', null,
  'and with a separator');
select is((select pseudo from profiles where id = pg_temp.p(2)), 'Rapide3031',
  'a refusal changes nothing');
select lives_ok($$select pg_temp.becomes(2, 'Rapidé 3031')$$,
  'a player writes their own pseudo otherwise');

-- 2. Signing up ------------------------------------------------------------------------------------
select pg_temp.act_as(3);
select throws_ok($$insert into profiles (id, pseudo, age_confirmed_at)
                   values (pg_temp.p(3), 'Methodique3031', now())$$, '23505', null,
  'a new player cannot take it either');
select lives_ok($$insert into profiles (id, pseudo, age_confirmed_at)
                  values (pg_temp.p(3), 'Methodique3032', now())$$,
  'a pseudo really different is free');

-- 3. Rights: the index computes the key with the rights of the one who writes ------------------------
reset role;
set local role service_role;
select lives_ok($$select pg_temp.becomes(3, 'Methodique3033')$$, 'the server writes a profile');
reset role;
select ok(not has_function_privilege('anon', 'private.pseudo_key(text)', 'execute'),
  'a visitor computes no key');
select ok(not has_schema_privilege('anon', 'private', 'usage'), 'nor reaches the private schema');

select * from finish();
rollback;
