-- pgTAP: the draft of bids before the mercato opens (#1167).
--   Before the opening, a participant adds, changes and withdraws lines of their draft, with the
--   checks of a bid (price, budget); nobody else reads them, nobody writes them directly.
--   At the opening the draft stays a draft; during round 1 « Valider mon brouillon » places its
--   lines as bids, sets aside those no longer valid and says why, then empties the draft.
--   The close of round 1 deletes the drafts never validated; then the draft is closed (FT054).
-- Rolled back at the end.
begin;
select plan(22);

-- Only the athletes of this test are in the catalogue.
update athletes set manager_price = null where manager_price is not null;

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('e1167000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('e1167000-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'e1167000-0000-0000-0000-0000000000f1'::uuid
$$;
grant execute on function pg_temp.player(int), pg_temp.athlete(int), pg_temp.league()
  to authenticated;

insert into auth.users (id, email)
select pg_temp.player(n), 'draft-' || n || '@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.player(n), 'Brouillon ' || n, now() from generate_series(1, 3) n;

-- Sprinters: 1 F 10, 2 M 20, 3 F 10, 4 M 10.
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.athlete(a.n), 'draft-athlete-' || a.n, 'Brouillon Athlète ' || a.n, 'FRA', a.sex,
       a.price
from (values (1, 'F', 10), (2, 'M', 20), (3, 'F', 10), (4, 'M', 10)) a(n, sex, price);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), '100 m', true from generate_series(1, 4) n;

-- Not open yet; players 1 and 2 take part, player 3 does not.
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at) values
  (pg_temp.league(), 'Mercato préparé', pg_temp.player(1),
   '{"budget": 60, "minTeamSize": 1,
     "quotas": [{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 5}],
     "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24}}', '{}', null);
insert into manager_members (league_id, user_id)
select pg_temp.league(), pg_temp.player(n) from generate_series(1, 2) n;

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;
create function pg_temp.draft(p_n int, p_athlete int, p_amount int) returns void
language sql as $$
  select pg_temp.as_player(p_n);
  select place_manager_draft(pg_temp.league(), pg_temp.athlete(p_athlete), p_amount);
$$;
grant execute on function pg_temp.draft(int, int, int) to authenticated;
create function pg_temp.undraft(p_n int, p_athlete int) returns void language sql as $$
  select pg_temp.as_player(p_n);
  select withdraw_manager_draft(pg_temp.league(), pg_temp.athlete(p_athlete));
$$;
grant execute on function pg_temp.undraft(int, int) to authenticated;
-- What validation set aside, as « athlete:why » in the order of the draft.
create function pg_temp.validate(p_n int) returns text language sql as $$
  select pg_temp.as_player(p_n);
  select coalesce(string_agg(right(v.draft_athlete::text, 2) || ':' || v.refusal, ','), '')
  from validate_manager_draft(pg_temp.league()) v;
$$;
grant execute on function pg_temp.validate(int) to authenticated;
-- What a player reads of the drafts of the league, under row level security.
create function pg_temp.drafts_seen(p_n int) returns text language sql as $$
  select pg_temp.as_player(p_n);
  select coalesce(string_agg(right(d.athlete_id::text, 2) || '=' || d.amount, ','
                             order by d.athlete_id), '')
  from manager_drafts d where d.league_id = pg_temp.league();
$$;
grant execute on function pg_temp.drafts_seen(int) to authenticated;
create function pg_temp.bids_of(p_n int) returns text language sql as $$
  select coalesce(string_agg(right(b.athlete_id::text, 2) || '=' || b.amount, ','
                             order by b.athlete_id), '')
  from manager_bids b where b.league_id = pg_temp.league() and b.user_id = pg_temp.player(p_n);
$$;

-- Before the opening ----------------------------------------------------------------------------
set local role authenticated;
select throws_ok($$select pg_temp.draft(3, 1, 10)$$, '42501', null,
  'someone outside the league has no draft');
select lives_ok($$select pg_temp.draft(1, 1, 15)$$,
  'a participant drafts a bid before the mercato opens');
select throws_ok($$select pg_temp.draft(1, 2, 19)$$, 'FT017', null,
  'a draft line is at least the reference price');
select throws_ok($$select pg_temp.draft(1, 2, 46)$$, 'FT018', null,
  'the draft lines together stay within the budget');
select lives_ok($$select pg_temp.draft(1, 2, 25)$$, 'a second line within the budget');
select lives_ok($$select pg_temp.draft(1, 3, 10)$$, 'a third line');
select lives_ok($$select pg_temp.undraft(1, 3)$$, 'a line is withdrawn');
select is(pg_temp.drafts_seen(1), 'a1=15,a2=25', 'the withdrawn line is gone');
select lives_ok($$select pg_temp.draft(1, 3, 10)$$, 'and drafted again');
select lives_ok($$select pg_temp.draft(2, 1, 10)$$, 'the second participant drafts too');
select is(pg_temp.drafts_seen(2), 'a1=10', 'a participant reads their own draft only');
select is(pg_temp.drafts_seen(3), '', 'someone outside the league reads no draft');
select throws_ok(
  $$insert into manager_drafts (league_id, user_id, athlete_id, amount)
    values (pg_temp.league(), pg_temp.player(1), pg_temp.athlete(4), 10)$$,
  '42501', null, 'nobody writes a draft line directly');
select throws_ok($$select pg_temp.validate(1)$$, 'FT016', null,
  'a draft is not validated before the mercato opens');

-- Round 1 ---------------------------------------------------------------------------------------
reset role;
update manager_leagues set mercato_opened_at = now() - interval '1 minute'
where id = pg_temp.league();
select is(pg_temp.bids_of(1), '', 'the opening does not turn the draft into bids');
set local role authenticated;
select lives_ok($$select pg_temp.draft(1, 1, 20)$$, 'during round 1 a line is changed');
reset role;
-- Athlete 3 leaves the catalogue; player 1 bids 20 on athlete 4: the draft (25 + 20) no longer
-- fits the budget of 60 in full.
update athletes set manager_price = null where id = pg_temp.athlete(3);
set local role authenticated;
select pg_temp.as_player(1);
select place_manager_bid(pg_temp.league(), pg_temp.athlete(4), 20);
select is(pg_temp.validate(1), 'a3:not_in_catalogue,a1:over_budget',
  'validation sets aside, in the order of the draft, the lines no longer valid, with why');
select is(pg_temp.drafts_seen(1), '', 'the validated draft is empty');
reset role;
select is(pg_temp.bids_of(1), 'a2=25,a4=20', 'the other lines are bids of round 1');

-- After round 1 ---------------------------------------------------------------------------------
update manager_leagues set mercato_opened_at = now() - interval '49 hours'
where id = pg_temp.league();
select private.close_manager_rounds();
select is((select count(*)::int from manager_drafts where league_id = pg_temp.league()), 0,
  'the close of round 1 deletes the drafts never validated');
set local role authenticated;
select throws_ok($$select pg_temp.draft(2, 1, 10)$$, 'FT054', null,
  'after round 1 there is no draft any more');
select throws_ok($$select pg_temp.validate(2)$$, 'FT054', null, 'nor any draft to validate');
reset role;

select * from finish();
rollback;
