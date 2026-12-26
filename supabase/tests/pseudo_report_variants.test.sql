-- pgTAP: a reported pseudo waits for the admin under its variants: other capitals, accents or
-- separators are the same pseudo (#2672).
-- Players: 1 admin, 2 Casse (reported), 3 Gina and 4 Milo (who report), 5 a pseudo of symbols.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(37);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('26720000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- The player takes another pseudo, as from their profile, then the admin is back.
create function pg_temp.becomes(p_n int, p_pseudo text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_n);
  update public.profiles set pseudo = p_pseudo where id = pg_temp.p(p_n);
  perform pg_temp.act_as(1);
end $$;
-- Players counted by the queue, the list and the file, in that order: '-' when nothing waits.
create function pg_temp.seen(p_n int) returns text language sql as $$
  select concat_ws(' ',
    coalesce(public.admin_next_report(pg_temp.p(p_n)) -> 'report' ->> 'players', '-'),
    (select coalesce(nullif(reports, 0)::text, '-')
     from public.admin_list_players(p_player => pg_temp.p(p_n))),
    coalesce((select string_agg(r ->> 'players', ',') from jsonb_array_elements(
      public.admin_player_file(pg_temp.p(p_n)) -> 'reports') r), '-'))
$$;
create function pg_temp.pseudo(p_n int) returns text language sql security definer as $$
  select pseudo from public.profiles where id = pg_temp.p(p_n)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int), pg_temp.becomes(int, text),
  pg_temp.seen(int), pg_temp.pseudo(int) to authenticated;

insert into auth.users (id, email)
select pg_temp.p(n), 'variant' || n || '-2672@example.test' from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin2672', 'Casse72 2', 'Gina2672', 'Milo2672', '★☆2672'])[n],
       now(), n = 1
from generate_series(1, 5) n;
update profiles set pseudo = '★☆★' where id = pg_temp.p(5);

create temp table line (name text primary key, id uuid);
grant all on line to authenticated;

-- 1. The same pseudo, written otherwise ------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(1);
create temp table before_reports as select to_handle from admin_player_counts();
select pg_temp.act_as(3);
select report_pseudo('Casse72 2', 'offensive');
select pg_temp.act_as(1);
select is(pg_temp.seen(2), '1 1 1', 'the report waits in the queue, the list and the file');
select pg_temp.becomes(2, 'casse72 2');
select is(pg_temp.seen(2), '1 1 1', 'it still does with another capital');
select pg_temp.becomes(2, 'Casse72  2');
select is(pg_temp.seen(2), '1 1 1', 'with one more space');
select pg_temp.becomes(2, 'Cassé72_2');
select is(pg_temp.seen(2), '1 1 1', 'with an accent and another separator');
select is((select to_handle from admin_player_counts()), (select to_handle + 1 from before_reports),
  'the counter keeps it');
select is((select count(*)::int from admin_list_players('Cassé72_2', 'reported')), 1,
  'and so does the filter of the reported players');

-- 2. One report per player, whatever the variant ---------------------------------------------------
select pg_temp.act_as(3);
select results_eq($$select pseudo from my_pseudo_reports()$$, $$values ('Cassé72_2')$$,
  'the one who reported finds it under its new form');
select report_pseudo('Cassé72_2', 'advertising');
reset role;
select is((select count(*)::int from pseudo_reports where player_id = pg_temp.p(2)), 1,
  'and does not report it twice');
-- Two reports by the same player, sent before this rule.
insert into pseudo_reports (player_id, pseudo, user_id, reason)
values (pg_temp.p(2), 'casse72 2', pg_temp.p(3), 'offensive');
set local role authenticated;
select is((select count(*)::int from my_pseudo_reports()), 1, 'two older ones are listed once');
select pg_temp.act_as(4);
select report_pseudo('Cassé72_2', 'offensive');
select pg_temp.act_as(1);
select is(pg_temp.seen(2), '2 2 2', 'and the admin counts players, not reports');

-- 3. « Rien à reprocher » ----------------------------------------------------------------------------
insert into line select 'dismiss',
  (admin_decide_report('pseudo', pg_temp.p(2), 'dismiss') ->> 'line')::uuid;
select is(pg_temp.seen(2), '- - -', 'the reports of all the variants are handled');
select is((select before ->> 'reports' from admin_actions
           where id = (select id from line where name = 'dismiss')), '2',
  'the Historique counts the players');
select pg_temp.becomes(2, 'CASSE72 2');
select is(pg_temp.seen(2), '- - -', 'another variant does not bring them back');
select pg_temp.act_as(3);
select report_pseudo('CASSE72 2', 'offensive');
select pg_temp.act_as(1);
select is(pg_temp.seen(2), '- - -', 'nor does the same player, by reporting it again');
select lives_ok($$select admin_undo_action((select id from line where name = 'dismiss'))$$,
  '« Annuler » after another variant');
select is(pg_temp.seen(2), '2 2 2', 'puts them all back');

-- 4. « Renommer et avertir » ---------------------------------------------------------------------------
insert into line select 'rename',
  (admin_decide_report('pseudo', pg_temp.p(2), 'warn', 'Pseudo inapproprié') ->> 'line')::uuid;
select matches(pg_temp.pseudo(2), '^Joueur_[0-9]{4}$', 'the pseudo is replaced');
select is(pg_temp.seen(2), '- - -', 'the reports leave with it');
select admin_undo_action((select id from line where name = 'rename'));
select is(pg_temp.pseudo(2), 'CASSE72 2', 'undone, the pseudo is back');
select is(pg_temp.seen(2), '2 2 2', 'with its reports');

-- 5. Another pseudo is another matter -------------------------------------------------------------------
select pg_temp.becomes(2, 'Casse72 3');
select is(pg_temp.seen(2), '- - -', 'a pseudo really different waits no more');
select is((select to_handle from admin_player_counts()), (select to_handle from before_reports),
  'nor counts');
select pg_temp.act_as(3);
select is((select count(*)::int from my_pseudo_reports()), 0, 'it is not reported yet');
select report_pseudo('Casse72 3', 'offensive');
select pg_temp.act_as(1);
select is(pg_temp.seen(2), '1 1 1', 'it can be');

-- 6. Neither letter nor digit ------------------------------------------------------------------------------
select pg_temp.act_as(3);
select report_pseudo('★☆★', 'offensive');
select pg_temp.act_as(1);
select is(pg_temp.seen(5), '1 1 1', 'a pseudo of symbols is reported');
select pg_temp.becomes(5, '★ ☆ ★');
select is(pg_temp.seen(5), '1 1 1', 'spaces do not change it');
select pg_temp.becomes(5, '♥♥');
select is(pg_temp.seen(5), '- - -', 'other symbols are another pseudo');
select pg_temp.becomes(5, '★☆★');
insert into line values ('symbols', admin_replace_pseudo(pg_temp.p(5), 'Pseudo inapproprié'));
select throws_ok($$select pg_temp.becomes(5, '★☆★')$$, 'FT132', null,
  'replaced, it is not taken back');
select lives_ok($$select pg_temp.becomes(5, '♥♥')$$, 'but other symbols are free');

-- 7. The key -------------------------------------------------------------------------------------------------
reset role;
select is(private.pseudo_key('KIKÔ_bis.2'), 'kikobis2', 'capitals, accents and separators are gone');
select is(private.pseudo_key(U&'Kiko\0301'), private.pseudo_key('Kikó'),
  'an accent apart is the same accent');
select isnt(private.pseudo_key('Иван2'), private.pseudo_key('Олег2'),
  'letters of another script count');
select isnt(private.pseudo_key('★'), private.pseudo_key('♥'), 'symbols alone are told apart');
select isnt(private.pseudo_key('--'), private.pseudo_key('__'), 'and so are separators alone');
select is(private.pseudo_key(null), null, 'no pseudo, no key');

-- 8. Rights --------------------------------------------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'private.waiting_pseudo_reports', 'select')
  and not has_table_privilege('anon', 'private.waiting_pseudo_reports', 'select'),
  'nobody but the database reads who reported');
select ok(not has_function_privilege('authenticated', 'private.pseudo_key(text)', 'execute')
  and not has_function_privilege('anon', 'private.pseudo_key(text)', 'execute'),
  'nor computes a key');

select * from finish();
rollback;
