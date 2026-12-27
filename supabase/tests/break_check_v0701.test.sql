-- pgTAP: the attacks of the v0.70.1 break check (#2629) on the corrected race counts and the bulk
-- Manager prices (#2628). What manager_price_corrected.test.sql already replays is not here.
-- Rolled back at the end.
begin;
select plan(34);

insert into auth.users (id, email) values
  ('c2629000-0000-0000-0000-000000000001', 'casse701-1@example.test'),
  ('c2629000-0000-0000-0000-000000000002', 'casse701-2@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2629000-0000-0000-0000-000000000001', 'Casse701 1', now(), true),
  ('c2629000-0000-0000-0000-000000000002', 'Casse701 2', now(), false);

create temp table yr as select season_of(private.paris_today()) as now;
grant select on yr to authenticated, anon;
-- One athlete per story, each with their own Diamond League: `s` is its season, 0 for the current
-- one. The same race is a competition of the game (game) and an imported meeting (import): it counts
-- once (#2640).
create temp table story (slug text primary key, s int, id uuid default gen_random_uuid());
insert into story (slug, s) values
  ('both', 0), ('withdrawn', 0), ('raised', 0), ('retyped', 0), ('deleted', 0), ('past-game-late', -1),
  ('past-withdrawn', -1), ('past-raised', -1), ('past-deleted', -1), ('past-game', -1),
  ('past-draft', -1), ('to-come', 1), ('to-come-zero', 1), ('direct', -1);
grant select on story to authenticated, anon;
insert into athletes (id, slug, name, country_code, gender)
select id, 'c2629-' || slug, 'Casse701 ' || slug, 'FRA', 'F' from story;

create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2629000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- Runs a request as the caller; its error code, « ok » without one.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create function pg_temp.game(p_slug text, p_draft boolean default false) returns void
language sql security definer as $$
  with c as (
    insert into public.competitions (slug, name, starts_on, ends_on, race_level, is_draft)
    select 'c2629-' || slug, 'Casse701 ' || slug, make_date(now + s, 6, 1), make_date(now + s, 6, 1),
           'diamond_league', p_draft
    from pg_temp.story, pg_temp.yr where slug = p_slug returning id
  )
  insert into public.competition_athletes (competition_id, athlete_id)
  select c.id, story.id from c, pg_temp.story where slug = p_slug
$$;
create function pg_temp.import(p_slug text) returns void language sql as $$
  select admin_save_race_meeting(null, 'Casse701 ' || slug, make_date(now + s, 6, 1), 'diamond_league',
           'start_list', jsonb_build_array(jsonb_build_object('athlete', id, 'event', '100m Women')), '[]')
  from story, yr where slug = p_slug
$$;
create function pg_temp.set_count(p_slug text, p_count int) returns void language sql as $$
  select admin_set_athlete_race_count(id, now + s, 'diamond_league', p_count)
  from story, yr where slug = p_slug
$$;
-- « count on the athlete page / eligible for a bulk price ».
create function pg_temp.seen(p_slug text) returns text language sql as $$
  select coalesce((select greatest(0, c.history + c.game + c.adjustment) from yr, athlete_race_counts(story.id) c
                   where c.season = now + s and c.race_level = 'diamond_league'), 0)
         || case when id in (select athlete_id from admin_manager_price_eligible_athletes())
                 then '/yes' else '/no' end
  from story where slug = p_slug
$$;
grant execute on function pg_temp.act_as(int), pg_temp.attempt(text), pg_temp.game(text, boolean),
  pg_temp.import(text), pg_temp.set_count(text, int), pg_temp.seen(text) to authenticated, anon;

set local role authenticated;
select pg_temp.act_as(1);

-- 1. A count set to zero during the season ----------------------------------------------------------
select pg_temp.game(v), pg_temp.import(v), pg_temp.set_count(v, 0)
from unnest(array['both', 'withdrawn', 'raised', 'retyped', 'deleted']) v;
select is(pg_temp.seen('both'), '0/no', 'zero typed on a race both in the game and imported excludes');
select pg_temp.set_count('withdrawn', 1);
select is(pg_temp.seen('withdrawn'), '1/yes', 'the correction taken back makes eligible again');
select is((select count(*)::int from athlete_race_adjustments j join story on id = athlete_id
           where slug = 'withdrawn'), 0, 'and leaves nothing behind');
select pg_temp.set_count('raised', 2);
select is(pg_temp.seen('raised'), '2/yes', 'so does a count raised above the race known');
select admin_delete_race_meeting(m.id) from race_history_meetings m where name = 'Casse701 deleted';
select is(pg_temp.seen('deleted'), '0/no', 'the imported meeting deleted after the zero changes nothing');
select pg_temp.import('deleted');
select is(pg_temp.seen('deleted'), '0/no', 'nor does the same meeting imported again');

-- 2. The same once the season is over ---------------------------------------------------------------
reset role;
update competitions set starts_on = starts_on - interval '1 year', ends_on = ends_on - interval '1 year'
where slug in (select 'c2629-' || slug from story where s = 0);
update race_history_meetings set held_on = held_on - interval '1 year'
where name in (select 'Casse701 ' || slug from story where s = 0);
update athlete_race_adjustments set season = season - 1 where athlete_id in (select id from story where s = 0);
update story set s = -1 where s = 0;
set local role authenticated;
select is(pg_temp.seen('both'), '0/no', 'once the season is over, the zero holds');
select is(pg_temp.seen('deleted'), '0/no', 'so does the one of the meeting imported again');
select ok(pg_temp.seen('withdrawn') like '%/yes', 'the correction taken back stays taken back');
select ok(pg_temp.seen('raised') like '%/yes', 'the count raised still makes eligible');
select pg_temp.set_count('retyped', 0);
select is(pg_temp.seen('retyped'), '0/no', 'zero typed again after the season excludes');
select pg_temp.set_count('retyped', 1);
select is(pg_temp.seen('retyped'), '1/yes', 'and one typed after it makes eligible');

-- 3. A count set to zero for a season that is over --------------------------------------------------
select pg_temp.import('past-game-late');
select pg_temp.set_count('past-game-late', 0);
select pg_temp.game('past-game-late');
select is(pg_temp.seen('past-game-late'), '0/no',
  'the competition of the game added after the import and the zero does not bring the athlete back');
select pg_temp.game(v), pg_temp.import(v), pg_temp.set_count(v, 0)
from unnest(array['past-withdrawn', 'past-raised', 'past-deleted', 'direct']) v;
select is(pg_temp.seen('past-withdrawn'), '0/no', 'zero typed on a race of last season excludes');
select pg_temp.set_count('past-withdrawn', 1);
select is(pg_temp.seen('past-withdrawn'), '1/yes', 'the correction taken back makes eligible again');
select pg_temp.set_count('past-raised', 3);
select is(pg_temp.seen('past-raised'), '3/yes', 'so does a count raised above the races known');
select pg_temp.set_count('past-raised', 0);
select is(pg_temp.seen('past-raised'), '0/no', 'and zero typed again excludes again');
select admin_delete_race_meeting(m.id) from race_history_meetings m where name = 'Casse701 past-deleted';
select is(pg_temp.seen('past-deleted'), '0/no', 'the imported meeting deleted after the zero changes nothing');

-- 4. Entered only in a competition of the game of last season ---------------------------------------
select pg_temp.game('past-game'), pg_temp.game('past-draft', true);
select ok(pg_temp.seen('past-game') like '%/yes', 'a competition of the game of last season is enough');
select admin_set_athlete_race_count(id, now + v.s, v.lvl, 0)
from story, yr, (values (-1, 'championship'), (-2, 'diamond_league'), (0, 'diamond_league')) v(s, lvl)
where slug = 'past-game';
select ok(pg_temp.seen('past-game') like '%/yes', 'whatever zero is typed for another level or season');
select ok(pg_temp.seen('past-draft') like '%/no', 'a draft competition is not enough');

-- 5. A season to come -------------------------------------------------------------------------------
select pg_temp.game(v) from unnest(array['to-come', 'to-come-zero']) v;
select pg_temp.set_count('to-come', 30);
select ok(pg_temp.seen('to-come') like '%/no', 'thirty races typed for next season do not make eligible');
select pg_temp.set_count('to-come-zero', 0);
select ok(pg_temp.seen('to-come-zero') like '%/no', 'nor does a competition of next season');
select is_empty($$
  select v.s, v.lvl, v.n from (values ('2101', '''championship''', '1'), ('1999', '''championship''', '1'),
    ('null', '''championship''', '1'), ('2027', '''other''', '1'), ('2027', 'null', '1'),
    ('2027', '''championship''', '-1'), ('2027', '''championship''', '31'), ('2027', '''championship''', 'null')) v(s, lvl, n)
  where pg_temp.attempt(format('select admin_set_athlete_race_count(%L, %s, %s, %s)',
          (select id from story where slug = 'to-come'), v.s, v.lvl, v.n)) <> '22023'$$,
  'a season, a level or a count out of bounds is refused');
select is(pg_temp.attempt($$select admin_set_athlete_race_count(gen_random_uuid(), 2027, 'championship', 1)$$),
  'P0002', 'so is an unknown athlete');

-- 6. The price of an excluded athlete, by a direct call ---------------------------------------------
create function pg_temp.price(p_fn text) returns text language sql as $$
  select format('select * from %s(%L)', p_fn,
                jsonb_build_array(jsonb_build_object('athlete', id, 'price', 9), jsonb_build_object('athlete', id, 'price', 8)))
  from story where slug = 'direct'
$$;
grant execute on function pg_temp.price(text) to authenticated, anon;
select is(pg_temp.seen('direct'), '0/no', 'the athlete is excluded');
select is(pg_temp.attempt(pg_temp.price('admin_apply_manager_prices')), 'ok', 'an admin asks for the price all the same');
select is(pg_temp.attempt(pg_temp.price('admin_apply_proposed_prices')), 'ok', 'by both ways');
select is((select manager_price from athletes where slug = 'c2629-direct'), null, 'and none is written');
select is(pg_temp.attempt('update athlete_race_adjustments set with_game = true'), '42501',
  'not even an admin changes what a correction counted in the table');
select pg_temp.act_as(2);
select is_empty($$
  select v from unnest(array[
    pg_temp.price('admin_apply_manager_prices'), pg_temp.price('admin_apply_proposed_prices'),
    'select admin_set_athlete_price((select id from story where slug = ''direct''), 9)',
    'select admin_set_athlete_race_count((select id from story where slug = ''direct''), 2026, ''diamond_league'', 1)',
    'select * from admin_manager_price_eligible_athletes()',
    'select * from private.manager_price_eligible_athletes()',
    'delete from athlete_race_adjustments']) v
  where pg_temp.attempt(v) <> '42501'$$,
  'a player prices nobody, corrects no count and reads no list');
select is((select count(*)::int from athlete_race_adjustments), 0, 'nor sees a correction');
-- No error: the row security leaves them no athlete to write. The last test reads the price.
update athletes set manager_price = 9 where slug = 'c2629-direct';
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is_empty($$
  select v from unnest(array[
    pg_temp.price('admin_apply_manager_prices'), pg_temp.price('admin_apply_proposed_prices'),
    'select admin_set_athlete_race_count((select id from story where slug = ''direct''), 2026, ''diamond_league'', 1)',
    'select * from admin_manager_price_eligible_athletes()', 'select * from athlete_race_adjustments']) v
  where pg_temp.attempt(v) <> '42501'$$, 'nor does a visitor');
reset role;
select is((select manager_price from athletes where slug = 'c2629-direct'), null, 'the athlete still has no price');

select * from finish();
rollback;
