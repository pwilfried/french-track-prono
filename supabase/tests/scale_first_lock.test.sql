-- pgTAP: the first lock of a competition, once passed, decides of its scale for good (#2548): moving,
-- deleting or adding an event no longer changes it. Rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values ('c2548000-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2548000-0000-0000-0000-000000000001', 'AdminVerrou', now(), true);

-- Under way, first lock 3 hours ago, second 1 hour ago: « deleted », « moved », « shifted ».
-- « added »: first lock 1 hour ago. « coming »: locks tomorrow. « draft »: mistyped, in the past.
insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 't2548-' || s, s, current_date - 1, current_date + 3, s = 'draft'
from unnest(array['deleted', 'moved', 'shifted', 'added', 'coming', 'draft']) s;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, c.slug || '-' || e.n, e.n || '00 m', 'F', now() + e.at, now() + e.at
from (values ('deleted', 1, interval '-3 hours'), ('deleted', 2, '-1 hour'),
             ('moved', 1, '-3 hours'), ('moved', 2, '-1 hour'),
             ('shifted', 1, '-3 hours'), ('shifted', 2, '-1 hour'),
             ('added', 1, '-1 hour'),
             ('coming', 1, '1 day'), ('coming', 2, '2 days'),
             ('draft', 1, '-3 hours')) as e (s, n, at)
join competitions c on c.slug = 't2548-' || e.s;
-- As when time alone has passed since the events were typed: in time (#2565), no lock is kept yet.
update events set lock_typed_late = false where slug like 't2548-%';
update competitions set first_lock_at = null where slug like 't2548-%';

-- Values long ago, then others 2 hours ago: between the two locks.
create function pg_temp.save_rule(p_key text, p_old numeric, p_new numeric) returns void
language sql as $$
  delete from scale_versions where key = p_key;
  insert into scale_versions (key, value, saved_at) values
    (p_key, p_old, now() - interval '100 days'), (p_key, p_new, now() - interval '2 hours')$$;
select pg_temp.save_rule('exact_slot', 3, 9);
select pg_temp.save_rule('joker_chrono', 15, 30);
select pg_temp.save_rule('joker_captain', 2, 3);
select pg_temp.save_rule('tolerance:100 m', 0.05, 0.1);
select pg_temp.save_rule('chrono_margin:100 m', 0.02, 0.04);

create function pg_temp.scale(p_competition text) returns text language sql as $$
  select string_agg(trim_scale(value)::text, ' ' order by key) from competition_scale('t2548-' || p_competition)
  where key in ('exact_slot', 'joker_chrono', 'joker_captain', 'tolerance:100 m', 'chrono_margin:100 m')$$;
create function pg_temp.old_scale() returns text language sql as $$select '0.02 3 2 15 0.05'$$;
create function pg_temp.new_scale() returns text language sql as $$select '0.04 9 3 30 0.1'$$;
grant execute on function pg_temp.scale(text), pg_temp.old_scale(), pg_temp.new_scale() to authenticated;

select is(pg_temp.scale('deleted'), pg_temp.old_scale(), 'under way: the scale of the first lock');
select is(pg_temp.scale('added'), pg_temp.new_scale(), 'locked after the change: the new scale');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c2548000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

select lives_ok($$select admin_delete_event('t2548-deleted-1')$$, 'the first event is deleted');
select is(pg_temp.scale('deleted'), pg_temp.old_scale(), 'the scale stays after the deletion');
select lives_ok($$select admin_delete_event('t2548-deleted-2')$$, 'the last event is deleted too');
select is(pg_temp.scale('deleted'), pg_temp.old_scale(), 'the scale stays without any event');

select lives_ok($$select admin_update_event('t2548-moved-1', 'final', now() + interval '1 day',
  now() + interval '1 day', true, 'Orage')$$, 'the first event is put off and reopened');
select is(pg_temp.scale('moved'), pg_temp.old_scale(), 'the scale stays after the move');
select lives_ok($$select admin_update_event('t2548-moved-2', 'final', now() + interval '1 day',
  now() + interval '1 day', true, 'Orage')$$, 'the second one is put off too');
select is(pg_temp.scale('moved'), pg_temp.old_scale(), 'the scale stays when every event reopens');
select lives_ok($$select admin_correct_scale('t2548-moved', '{"exact_slot": 5}', 'Erreur', 'Titre', null)$$,
  'its scale can still be corrected: it is under way');
select is(pg_temp.scale('moved'), '0.02 5 2 15 0.05', 'and takes the correction');

select lives_ok($$select admin_add_event('t2548-added', 't2548-added-0', '400 m', 'F', 'final',
  now() - interval '5 hours', now() - interval '5 hours')$$, 'an older event is added');
-- The correction above also saved 5 for the competitions to come: « added » locked before it.
select is(pg_temp.scale('added'), pg_temp.new_scale(), 'the scale stays after the addition');

reset role;
-- One statement moves every event: the first lock before it counts, whatever the order of the rows.
update events set lock_at = now() + interval '1 day', starts_at = now() + interval '1 day'
where slug like 't2548-shifted-%';
select is(pg_temp.scale('shifted'), pg_temp.old_scale(), 'the scale stays when all the events move at once');
select is((select first_lock_at from competitions where slug = 't2548-shifted'),
  now() - interval '3 hours', 'the earliest lock is kept');
update events set lock_at = now() - interval '1 minute' where slug like 't2548-shifted-%';
update events set lock_at = now() + interval '1 day' where slug like 't2548-shifted-%';
select is((select first_lock_at from competitions where slug = 't2548-shifted'),
  now() - interval '3 hours', 'a lock kept is not replaced by a later one');

-- Before the first lock, the competition follows its events.
update events set lock_at = now() + interval '3 days', starts_at = now() + interval '3 days'
where slug = 't2548-coming-1';
select is((select first_lock_at from competitions where slug = 't2548-coming'), null,
  'a first lock to come is not kept');
select is(private.first_lock((select id from competitions where slug = 't2548-coming')),
  now() + interval '2 days', 'the first lock follows the events');
update events set lock_at = now() - interval '3 hours' where slug = 't2548-coming-1';
select is(pg_temp.scale('coming'), pg_temp.old_scale(), 'moved before the change: the old scale');

-- Nobody has seen a draft: its dates may still be corrected.
select is(pg_temp.scale('draft'), pg_temp.old_scale(), 'a draft with a date in the past');
update events set lock_at = now() + interval '1 day', starts_at = now() + interval '1 day'
where slug = 't2548-draft-1';
select is((select first_lock_at from competitions where slug = 't2548-draft'), null,
  'a draft keeps no lock');

select lives_ok($$delete from competitions where slug = 't2548-shifted'$$,
  'a competition is deleted with its events');
select ok(not has_function_privilege('authenticated', 'private.first_lock(uuid)', 'execute')
          and not has_function_privilege('anon', 'private.first_lock(uuid)', 'execute'),
  'players do not call first_lock');
select ok(not has_function_privilege('authenticated', 'private.keep_first_lock()', 'execute')
          and not has_function_privilege('anon', 'private.keep_first_lock()', 'execute'),
  'players do not call keep_first_lock');

select * from finish();
rollback;
