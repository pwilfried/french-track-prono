import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, expect, it } from "vitest";

import { joinTestLeague, seedAthletes, sql } from "../src/infra/contract/database";
import { FACT_DAYS, GAME_DAYS, advance, advanceAll } from "./database";

// Against the local Supabase. Each test has its own competition: two finals, in 3 h and in 5 h.
let slug: string;
let player: string;

beforeEach(() => {
  slug = `test-rehearsal-${randomUUID().slice(0, 8)}`;
  player = sql(`insert into auth.users (id, email)
    values (gen_random_uuid(), '${slug}@example.test') returning id`);
  sql(`insert into profiles (id, pseudo, age_confirmed_at)
    values ('${player}', '${slug.slice(5)}', now())`);
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      select '${slug}', 'Test', d, d from (select (now() at time zone 'Europe/Paris')::date as d) t
      returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select c.id, '${slug}-' || h, d, 'M', now() + make_interval(hours => h),
             now() + make_interval(hours => h, mins => -5)
      from c, (values (3, '100 m'), (5, '200 m')) v (h, d) returning id
    ), a as (${seedAthletes} limit 3)
    insert into entries (event_id, athlete_id) select e.id, a.id::uuid from e, a`);
});

afterEach(() => {
  sql(`delete from competitions where slug = '${slug}'`);
  sql(`delete from auth.users where id = '${player}'`);
});

const ofFirst = (expression: string) =>
  sql(`select ${expression} from events e join competitions c on c.id = e.competition_id
       where e.slug = '${slug}-3'`);
const ofSecond = (expression: string) =>
  sql(`select ${expression} from events e where e.slug = '${slug}-5'`);
const predict = (hours: number) =>
  sql(`select set_config('request.jwt.claims', '{"sub":"${player}","role":"authenticated"}', true);
    set local role authenticated;
    insert into predictions (user_id, event_id, p1, p2, p3)
    select '${player}', e.id, (array_agg(en.athlete_id))[1], (array_agg(en.athlete_id))[2],
           (array_agg(en.athlete_id))[3]
    from events e join entries en on en.event_id = e.id
    where e.slug = '${slug}-${hours}' group by e.id`);

it("moves every start with its lock, by the same step", async () => {
  const before = Number(ofFirst("extract(epoch from e.lock_at)"));

  const moved = await advance([slug], { minutes: 180 });

  expect(moved.events).toBe(2);
  expect(before - Number(ofFirst("extract(epoch from e.lock_at)"))).toBe(180 * 60);
  for (const event of [ofFirst, ofSecond])
    expect(event("e.starts_at - e.lock_at")).toBe("00:05:00");
});

it("keeps a lock before its start across the hour repeated at the end of October (#3085)", async () => {
  sql(`update events set lock_at = '2026-10-25 00:55+00', starts_at = '2026-10-25 01:00+00'
       where slug = '${slug}-3'`);

  await advance([slug], { minutes: 60 }, { acceptLateMembers: true });

  expect(ofFirst("e.starts_at - e.lock_at")).toBe("00:05:00");
});

it("closes the predictions of the final gone by, and of no other", async () => {
  joinTestLeague(player, slug);

  await advance([slug], { minutes: 180 }, { acceptLateMembers: true });

  expect(() => predict(3)).toThrow(/lock/i);
  expect(() => predict(5)).not.toThrow();
});

it("leaves a lock as if it had passed by itself, never as typed too late", async () => {
  const typed = Number(ofFirst("extract(epoch from e.lock_typed_at)"));

  await advance([slug], { minutes: 180 });
  await advance([slug], { minutes: 30 });

  expect(ofFirst("e.lock_typed_late")).toBe("f");
  expect(typed - Number(ofFirst("extract(epoch from e.lock_typed_at)"))).toBe(210 * 60);
  // The scale of a competition is the one of its first lock.
  expect(ofFirst("private.first_lock(c.id) = e.lock_at")).toBe("t");
});

it("keeps the days of the competition on those of its events, and their hour in Paris", async () => {
  const hour = ofFirst("to_char(e.starts_at at time zone 'Europe/Paris', 'HH24:MI')");
  const gap = "(e.starts_at at time zone 'Europe/Paris')::date - c.starts_on";
  const before = ofFirst(gap);

  // Far enough to cross a change of clocks.
  await advance([slug], { days: 200 });

  expect(ofFirst("to_char(e.starts_at at time zone 'Europe/Paris', 'HH24:MI')")).toBe(hour);
  expect(ofFirst(gap)).toBe(before);
});

it("refuses a step that would lock a final before a player joined the league", async () => {
  joinTestLeague(player, slug);

  await expect(advance([slug], { minutes: 180 })).rejects.toThrow(/Longest step now: 17\d min/);
  // One minute before the first lock: nobody loses anything.
  await expect(advance([slug], { minutes: 174 })).resolves.toMatchObject({ events: 2 });
});

it("refuses to go back in time, and an unknown competition", async () => {
  await expect(advance([slug], { minutes: -5 })).rejects.toThrow(/only goes forward/);
  await expect(advance([slug, "nowhere"], { minutes: 5 })).rejects.toThrow(/nowhere/);
});

it("lets months pass for the whole game without touching points, nor what a league counts", async () => {
  joinTestLeague(player, slug);
  const league = sql(`select id from leagues where owner_id = '${player}'`);
  // The first final has locked: one player joined the league before, the other one after.
  const late = sql(`insert into auth.users (id, email)
    values (gen_random_uuid(), 'late-${slug}@example.test') returning id`);
  try {
    sql(`insert into profiles (id, pseudo, age_confirmed_at)
      values ('${late}', 'late-${slug.slice(5)}', now())`);
    predict(3);
    sql(`insert into league_members (league_id, user_id) values ('${league}', '${late}')`);
    sql(`update league_memberships set joined_at = now() - interval '2 hours'
      where league_id = '${league}' and user_id = '${player}'`);
    sql(`update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
      where slug = '${slug}-3'`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select u, e.competition_id, e.id, 'prediction', 7, 'test'
      from events e, unnest(array['${player}', '${late}']::uuid[]) u where e.slug = '${slug}-3'`);
    sql(`insert into league_predictions (league_id, user_id, event_id)
      select '${league}', u, e.id
      from events e, unnest(array['${player}', '${late}']::uuid[]) u where e.slug = '${slug}-3'`);
    const inLeague = (id: string) =>
      sql(`select coalesce(sum(points), 0) from private.league_member_points('${league}')
        where user_id = '${id}'`);
    const everyScore = () => sql("select count(*) || ' ' || sum(points) from score_events");
    const joinedBeforeLock = () =>
      sql(`select extract(epoch from e.lock_at - m.joined_at)::int from events e, league_members m
        where e.slug = '${slug}-3' and m.league_id = '${league}' and m.user_id = '${player}'`);
    const before = [inLeague(player), inLeague(late), everyScore(), joinedBeforeLock()];
    expect(before.slice(0, 2)).toEqual(["7", "0"]);
    const signedUp = Number(
      ofFirst(`(select extract(epoch from created_at) from profiles
      where id = '${player}')`),
    );

    await advanceAll({ days: 60, minutes: 90 });
    await advanceAll({ days: 61 });

    expect([inLeague(player), inLeague(late), everyScore(), joinedBeforeLock()]).toEqual(before);
    // The account is as old as the time gone by, give or take the change of clocks.
    const aged =
      signedUp -
      Number(
        ofFirst(`(select extract(epoch from created_at) from profiles
      where id = '${player}')`),
      );
    expect(Math.abs(aged - (121 * 86_400 + 90 * 60))).toBeLessThanOrEqual(3600);
  } finally {
    sql(`delete from auth.users where id = '${late}'`);
  }
});

it("knows every day of the database, as one of the game or as a fact", () => {
  const days = sql(`select string_agg(table_name || '.' || column_name, ' ')
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where t.table_type = 'BASE TABLE' and table_schema in ('public', 'private')
      and c.data_type = 'date'`).split(" ");

  expect(days.sort()).toEqual([...Object.keys(GAME_DAYS), ...FACT_DAYS].sort());
});
