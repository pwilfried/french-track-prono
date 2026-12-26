-- pgTAP: a player reports a pseudo, and the admin replaces it with a warning (#2388).
-- Players: 1 admin, 2 Kiko (reported), 3 Gina and 4 Milo (who report), 5 another admin.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(62);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('23880000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int) to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.p(n), 'pseudo-report' || n || '@example.test' from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin2388', 'Kiko du 2388', 'Gina2388', 'Milo2388', 'Ex2388'])[n],
       now(), n in (1, 5)
from generate_series(1, 5) n;
create function pg_temp.kiko() returns text language sql security definer as $$
  select pseudo from public.profiles where id = '23880000-0000-0000-0000-000000000002'
$$;
grant execute on function pg_temp.kiko() to authenticated;

-- 1. Rights --------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select report_pseudo('Kiko du 2388', 'offensive')$$, '42501', null,
  'a visitor reports nothing');
select throws_ok($$select * from my_pseudo_reports()$$, '42501', null, 'nor reads reports');
select throws_ok($$select * from pseudo_reports$$, '42501', null, 'nor the table');
select throws_ok($$select admin_replace_pseudo(pg_temp.p(2), 'Motif')$$, '42501', null,
  'nor replaces a pseudo');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'dismiss')$$, '42501', null,
  'nor dismisses reports');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select report_pseudo('Kiko du 2388', 'offensive')$$, '42501', null,
  'nobody signed in reports nothing');
select pg_temp.act_as(3);
select throws_ok($$select * from pseudo_reports$$, '42501', null,
  'a player does not read the table: nobody learns who reported');
select throws_ok($$insert into pseudo_reports (player_id, pseudo, user_id, reason)
  values (pg_temp.p(2), 'Kiko du 2388', pg_temp.p(4), 'offensive')$$, '42501', null,
  'nor reports in the name of another');
select throws_ok($$select admin_replace_pseudo(pg_temp.p(2), 'Motif')$$, '42501', null,
  'a player replaces no pseudo');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'dismiss')$$, '42501', null,
  'nor dismisses reports');

-- 2. Reporting -----------------------------------------------------------------------------------
select throws_ok($$select report_pseudo('Gina2388', 'offensive')$$, 'P0002', null,
  'one''s own pseudo is not reported');
select throws_ok($$select report_pseudo('Personne2388', 'offensive')$$, 'P0002', null,
  'nor a pseudo nobody has');
select throws_ok($$select report_pseudo(null, 'offensive')$$, 'P0002', null, 'nor none');
select throws_ok($$select report_pseudo('Kiko du 2388', 'Je le déteste')$$, '22023', null,
  'no free text: a reason out of the list is refused');
select throws_ok($$select report_pseudo('Kiko du 2388', null)$$, '22023', null,
  'nor a missing reason');
select lives_ok($$select report_pseudo('Kiko du 2388', 'offensive')$$, 'a player reports a pseudo');
select lives_ok($$select report_pseudo('Kiko du 2388', 'advertising')$$,
  'a second report raises nothing');
select results_eq($$select pseudo from my_pseudo_reports()$$, $$values ('Kiko du 2388')$$,
  'the player finds what they reported');
select pg_temp.act_as(4);
select is((select count(*)::int from my_pseudo_reports()), 0, 'but not what the others reported');
select report_pseudo('Kiko du 2388', 'offensive');
reset role;
select results_eq(
  $$select user_id, reason from pseudo_reports where player_id = pg_temp.p(2) order by user_id$$,
  $$values (pg_temp.p(3), 'offensive'), (pg_temp.p(4), 'offensive')$$,
  'one report per player, the first one kept');

-- The reported player learns nothing, and nothing happens to them.
set local role authenticated;
select pg_temp.act_as(2);
select is((select count(*)::int from my_pseudo_reports()) + (select count(*)::int from my_sanctions()),
  0, 'the reported player reads nothing of it, and gets no sanction by itself');
select is(pg_temp.kiko(), 'Kiko du 2388', 'and keeps their pseudo');

-- 3. What the admin reads ------------------------------------------------------------------------
select pg_temp.act_as(1);
select is((select reports::int from admin_list_players(p_player => pg_temp.p(2))), 2,
  'the list counts the reports');
select is((select count(*)::int from admin_list_players('Kiko du 2388', 'reported')), 1,
  'the filter of the reported players keeps them');
create temp table counted as select to_handle from admin_player_counts();
select is((select (r - 'last_at') from jsonb_array_elements(
             admin_player_file(pg_temp.p(2)) -> 'reports') r),
  jsonb_build_object('id', pg_temp.p(2), 'kind', 'pseudo', 'code', 'offensive', 'league', null,
                     'players', 2),
  'one line for the pseudo, however many players reported it');
select ok(admin_player_file(pg_temp.p(2))::text !~ (pg_temp.p(3) || '|' || pg_temp.p(4)),
  'never who reported');

-- 4. Another pseudo is another matter --------------------------------------------------------------
select pg_temp.act_as(2);
update profiles set pseudo = 'Kiko bis 2388' where id = pg_temp.p(2);
select pg_temp.act_as(1);
select is((select reports::int from admin_list_players(p_player => pg_temp.p(2))), 0,
  'a pseudo the player changed waits no more');
select is((select to_handle from admin_player_counts()), (select to_handle - 1 from counted),
  'one thing less to handle');
select pg_temp.act_as(3);
select is((select count(*)::int from my_pseudo_reports()), 0, 'the new pseudo is not reported yet');
select lives_ok($$select report_pseudo('Kiko bis 2388', 'impersonation')$$, 'it can be');
select throws_ok($$select report_pseudo('Kiko du 2388', 'offensive')$$, 'P0002', null,
  'the former one is nobody''s');

-- 5. « Rien à reprocher » ---------------------------------------------------------------------------
select pg_temp.act_as(1);
select lives_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'dismiss')$$,
  'the admin dismisses');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'dismiss')$$, 'FT134', null,
  'once');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(9), 'dismiss')$$, 'FT134', null,
  'an unknown player');
select is((select reports::int from admin_list_players(p_player => pg_temp.p(2))), 0,
  'nothing waits any more');
select is((select count(*)::int from admin_actions where payload ->> 'player' = pg_temp.p(2)::text
           and payload ->> 'action' = 'dismiss'), 1, 'logged once');
select pg_temp.act_as(3);
select report_pseudo('Kiko bis 2388', 'offensive');
select is((select count(*)::int from my_pseudo_reports()), 1,
  'still reported for the player who did');
select pg_temp.act_as(1);
select is((select reports::int from admin_list_players(p_player => pg_temp.p(2))), 0,
  'who does not bring it back by reporting it again');

-- 6. Suspended, or over the limit ---------------------------------------------------------------------
reset role;
insert into player_sanctions (user_id, kind, reason, ends_at)
values (pg_temp.p(4), 'suspension', 'Spam', now() + interval '1 day');
set local role authenticated;
select pg_temp.act_as(4);
select throws_ok($$select report_pseudo('Kiko bis 2388', 'offensive')$$, 'FT014', null,
  'a suspended player reports nothing');
reset role;
delete from player_sanctions where user_id = pg_temp.p(4);
insert into auth.users (id, email)
select ('23881111-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'many' || n || '-2388@example.test'
from generate_series(1, 20) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('23881111-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Many2388 ' || n, now()
from generate_series(1, 20) n;
-- Milo reported Kiko's former pseudo: 19 left today.
insert into pseudo_reports (player_id, pseudo, user_id, reason)
select id, pseudo, pg_temp.p(4), 'advertising' from profiles
where pseudo like 'Many2388 %' and pseudo <> 'Many2388 20';
set local role authenticated;
select throws_ok($$select report_pseudo('Many2388 20', 'offensive')$$, 'FT035', null,
  'a 21st report in 24 hours is refused');
select lives_ok($$select report_pseudo('Many2388 1', 'offensive')$$,
  'what was already reported still raises nothing');
reset role;
select throws_ok($$select private.check_report_limit()$$, 'FT035', null,
  'and the shared limit counts them for the leagues and the reactions');
set local role authenticated;

-- 7. The admin replaces the pseudo ----------------------------------------------------------------------
select pg_temp.act_as(1);
select throws_ok($$select admin_replace_pseudo(pg_temp.p(2), '  ')$$, '22023', null,
  'a reason is required');
select throws_ok($$select admin_replace_pseudo(pg_temp.p(5), 'Motif')$$, 'P0002', null,
  'an admin is never renamed');
create temp table line (name text primary key, id uuid);
select lives_ok($$insert into line
  values ('replace', admin_replace_pseudo(pg_temp.p(2), ' Pseudo inapproprié '))$$,
  'the admin replaces a pseudo');
select matches(pg_temp.kiko(), '^Joueur_[0-9]{4}$', 'by « Joueur_ » and digits');
select throws_ok($$select admin_replace_pseudo(pg_temp.p(2), 'Motif')$$, 'FT133', null,
  'a double tap neither renames nor warns twice');
select results_eq(
  $$select payload ->> 'action', before, after, reversible, reason from admin_actions
    where id = (select id from line where name = 'replace')$$,
  $$select 'rename', '{"pseudo": "Kiko bis 2388"}'::jsonb, jsonb_build_object('pseudo', pg_temp.kiko()),
           true, 'Pseudo inapproprié'$$,
  'the Historique tells it, and can undo it');

select pg_temp.act_as(2);
select results_eq($$select kind, reason, read, new_pseudo from my_sanctions()$$,
  $$select 'warning', 'Pseudo inapproprié', false, pg_temp.kiko()$$,
  'the player reads why, and their pseudo meanwhile');
select throws_ok($$update profiles set pseudo = 'Kiko bis 2388' where id = pg_temp.p(2)$$,
  'FT132', null, 'the former pseudo is not taken back');
select throws_ok($$update profiles set pseudo = 'KIKÔ_bis.2388' where id = pg_temp.p(2)$$,
  'FT132', null, 'nor with other capitals, accents or separators');
select lives_ok($$update profiles set bib_number = 12 where id = pg_temp.p(2)$$,
  'the rest of the profile changes');
select lives_ok($$update profiles set pseudo = 'Kiko propre' where id = pg_temp.p(2)$$,
  'another pseudo is chosen');
select is((select new_pseudo from my_sanctions()), null,
  'the message no longer gives a pseudo that is not theirs');
select throws_ok($$update profiles set pseudo = 'Kiko bis 2388' where id = pg_temp.p(2)$$,
  'FT132', null, 'the former one stays refused');
select pg_temp.act_as(3);
select lives_ok($$update profiles set pseudo = 'Kiko bis 2388' where id = pg_temp.p(3)$$,
  'to this player only');
update profiles set pseudo = 'Gina2388' where id = pg_temp.p(3);

-- 8. « Annuler » --------------------------------------------------------------------------------------------
select pg_temp.act_as(1);
select throws_ok(format('select admin_undo_action(%L)', (select id from line where name = 'replace')),
  'FT070', null, 'not undone once the player chose another pseudo');
insert into line values ('again', admin_replace_pseudo(pg_temp.p(2), 'Erreur'));
select lives_ok(format('select admin_undo_action(%L)', (select id from line where name = 'again')),
  'a replacement is undone');
select is(pg_temp.kiko(), 'Kiko propre', 'the pseudo is back');
select is((select count(*)::int from player_sanctions
           where user_id = pg_temp.p(2) and reason = 'Erreur'), 0, 'the warning is gone');
insert into line values ('taken', admin_replace_pseudo(pg_temp.p(2), 'Erreur'));
select pg_temp.act_as(3);
update profiles set pseudo = 'Kiko propre' where id = pg_temp.p(3);
select pg_temp.act_as(1);
select throws_ok(format('select admin_undo_action(%L)', (select id from line where name = 'taken')),
  'FT070', null, 'not undone once another player took the pseudo');

-- 9. An account deleted takes its reports along, given and received -----------------------------------------
reset role;
select private.delete_account(pg_temp.p(4));
select private.delete_account(pg_temp.p(2));
select is((select count(*)::int from pseudo_reports
           where pg_temp.p(4) = user_id or pg_temp.p(2) = player_id), 0, 'nothing is left');

select * from finish();
rollback;
