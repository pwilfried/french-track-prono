-- pgTAP: an admin forces a competition « À la une » (#1304); a player cannot. Rolled back.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('fefefefe-0000-0000-0000-000000000001', 'admin@example.test'),
  ('fefefefe-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('fefefefe-0000-0000-0000-000000000001', 'Admin', now()),
  ('fefefefe-0000-0000-0000-000000000002', 'Joueur', now());
update profiles set is_admin = true where id = 'fefefefe-0000-0000-0000-000000000001';
insert into competitions (slug, name, starts_on, ends_on) values
  ('feat-a', 'Feat A', current_date + 5, current_date + 6),
  ('feat-b', 'Feat B', current_date + 9, current_date + 10);
insert into competitions (slug, name, starts_on, ends_on, is_draft) values
  ('feat-draft', 'Feat draft', current_date + 5, current_date + 6, true);

select ok(not has_function_privilege('anon', 'admin_set_featured_competition(text)', 'execute'),
  'anon cannot execute admin_set_featured_competition');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fefefefe-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$ select admin_set_featured_competition('feat-a') $$, '42501',
  'only an admin can feature a competition', 'a player cannot force a competition');

select set_config('request.jwt.claims',
  '{"sub":"fefefefe-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select admin_set_featured_competition('feat-a');
select is((select slug from competitions where featured), 'feat-a', 'the competition is forced');
select admin_set_featured_competition('feat-b');
select is((select array_agg(slug) from competitions where featured), array['feat-b'],
  'forcing another one replaces the first');
select throws_ok($$ select admin_set_featured_competition('nope') $$, 'FT004',
  'unknown competition', 'an unknown competition is refused');
select throws_ok($$ select admin_set_featured_competition('feat-draft') $$, 'FT004',
  'unknown competition', 'a draft cannot be forced');
select is((select count(*)::int from competitions where featured and is_draft), 0,
  'no draft is forced');
select is((select after ->> 'featured' from admin_actions
           where action = 'edit_competition' and before ->> 'featured' = 'feat-a'),
  'feat-b', 'the change is in the history, before and after');
select admin_set_featured_competition(null);
select is((select count(*)::int from competitions where featured), 0, 'the forcing is released');

select * from finish();
rollback;
