-- pgTAP: a name typed through the API cannot hide a banned word nor be invisible (#1762):
-- zero-width space, invisible name, line break, right-to-left override, look-alike letter.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('17620000-0000-0000-0000-000000000001', 'creator@example.test'),
  ('17620000-0000-0000-0000-000000000002', 'newcomer@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('17620000-0000-0000-0000-000000000001', 'Createur', now());

insert into competitions (slug, name, starts_on, ends_on)
values ('test-readable-names', 'Test', current_date + 10, current_date + 11);
-- Six season competitions, far ahead, for a Manager league (#644).
insert into competitions (slug, name, starts_on, ends_on)
select 'tap-readable-' || n, 'Saison ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n
from generate_series(1, 6) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'tap-readable-%';
create function pg_temp.season() returns uuid[] language sql stable as $$
  select array_agg(id) from competitions where slug like 'tap-readable-%'
$$;
grant execute on function pg_temp.season() to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"17620000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- League names, public or private: the same rules as validateLeagueName. A public name is first
-- checked against the banned words, and a name that cannot be read counts as banned (FT010).
select throws_ok(
  $$select create_league(E'Ligue Off\u200Bicielle', array['test-readable-names'], true)$$,
  'FT010', null, 'a public league name with a zero-width space is refused');
select throws_ok(
  $$select create_league(E'Ligue Off\u200Bicielle', array['test-readable-names'])$$,
  'FT076', null, 'a private one too');
select throws_ok(
  $$select create_league(E'\u200B\u200B', array['test-readable-names'])$$,
  'FT076', null, 'an invisible name is refused');
select throws_ok(
  $$select create_league(E'Ligue\nX', array['test-readable-names'])$$,
  'FT076', null, 'a name with a line break is refused');
select throws_ok(
  $$select create_league(E'Ligue \u202Eelleiciffo', array['test-readable-names'])$$,
  'FT076', null, 'a name with a right-to-left override is refused');
select throws_ok(
  $$select create_league(E'Ligue \u043Efficielle', array['test-readable-names'], true)$$,
  'FT010', null, 'a public name with a Cyrillic look-alike is refused');
select throws_ok(
  $$select create_league(E'Ligue \u043Efficielle', array['test-readable-names'])$$,
  'FT076', null, 'a private one too');
select throws_ok(
  $$select create_league('<b>Ligue</b>', array['test-readable-names'])$$,
  'FT076', null, 'a name with angle brackets is refused');
select lives_ok(
  $$select create_league('L’Été des sprinteurs 🏃', array['test-readable-names'], true)$$,
  'a name with accents, a curly apostrophe and an emoji is fine');
select is((select count(*)::int from leagues where owner_id = '17620000-0000-0000-0000-000000000001'),
  1, 'only the readable league was created');

select throws_ok(
  $$select create_manager_league(E'Les \u043Efficiels', true, pg_temp.season())$$,
  'FT010', null, 'a Manager league name with a look-alike is refused');
select lives_ok($$select create_manager_league('Les Sauteurs', false, pg_temp.season())$$,
  'a readable Manager league name is fine');
reset role;
select throws_ok($$update manager_leagues set name = E'Les\nSauteurs' where name = 'Les Sauteurs'$$,
  'FT076', null, 'any write of a Manager league name follows the same rules');
select throws_ok($$update leagues set name = E'Ligue\u200B' where name like 'L’Été%'$$,
  'FT076', null, 'any write of a league name too');
set local role authenticated;

-- Pseudos and clubs: a name that cannot be read is treated as banned.
select ok(is_banned_name(E'Ligue Off\u200Bicielle'), 'a zero-width space hides no banned word');
select ok(is_banned_name(E'Ligue \u043Efficielle'), 'a look-alike letter hides no banned word');
select ok(not is_banned_name('Les Foulées de Sceaux 🇫🇷'), 'a readable name is not banned');

select set_config('request.jwt.claims',
  '{"sub":"17620000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at)
    values ('17620000-0000-0000-0000-000000000002', E'\u043Efficiel', now())$$,
  'FT013', null, 'a pseudo with a look-alike letter is refused');
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at)
    values ('17620000-0000-0000-0000-000000000002', E'An\u200Bna', now())$$,
  'FT013', null, 'a pseudo with a zero-width space is refused');
select lives_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at)
    values ('17620000-0000-0000-0000-000000000002', 'Élodie_92', now())$$,
  'an ordinary pseudo with an accent is accepted');

select * from finish();
rollback;
