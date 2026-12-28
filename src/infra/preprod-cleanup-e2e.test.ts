import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TEST_ATHLETE } from "../../e2e/test-athletes";
import { sqlScript } from "./contract/database";

// The clean-up of the test athletes in pre-production (#2400). Only that part of the script runs,
// in a transaction rolled back: the rest would lock the rows of the other test files.
const script = readFileSync("ci/preprod/cleanup-e2e.sql", "utf8");
const athletesPart = script.slice(
  script.indexOf("create temp table e2e_athletes"),
  script.indexOf("-- Disciplines made by the admin test"),
);

const tag = `${100000 + (Date.now() % 900000)}`;
const testSlugs = [
  `result-0-${tag}`,
  `early-1-${tag}`,
  `my-predictions-2-${tag}`,
  `mjoker-me-1-${tag}`,
  `chain-0-${tag}`,
  `fini-athlete-${tag}`,
  `collee-gardee-${tag}`,
  `enchere-reserve-mjx${tag}a`,
  `annuairemjx${tag}-une-e2e`,
  `e2e-result-0-${tag}`,
  `inventee-abcdefgh`,
];
// The demo set, and names a real athlete could have.
const keptSlugs = [
  `demo-f-100m-${tag}`,
  "finale-early",
  "colleen-quigley-test",
  "early-result",
  "early-bird-2",
  "chain-smith",
  "result-photo-gm",
];
/** Named by the prediction of someone who is not an invented player. */
const predictedSlug = `e2e-predicted-${tag}`;

const list = (slugs: string[]) => slugs.map((s) => `'${s}'`).join(", ");

const setUp = `
  insert into athletes (slug, name, country_code, gender)
    select s, 'Nettoyage ' || s, 'FRA', 'F'
    from unnest(array[${list([...testSlugs, ...keptSlugs, predictedSlug])}]) s;
  insert into auth.users (id, email) values
    ('00000000-0000-4000-9f00-000000002400', 'demo-cleanup-${tag}@example.test'),
    ('00000000-0000-4000-9f00-000000002402', 'demo-cleanup-${tag}@players.example'),
    ('00000000-0000-4000-9f00-000000002401', 'someone-${tag}@example.org');
  insert into profiles (id, pseudo, age_confirmed_at) values
    ('00000000-0000-4000-9f00-000000002400', 'Net ${tag} A', now()),
    ('00000000-0000-4000-9f00-000000002401', 'Net ${tag} B', now()),
    ('00000000-0000-4000-9f00-000000002402', 'Net ${tag} C', now());
  with c as (
    insert into competitions (slug, name, starts_on, ends_on)
      values ('cleanup-${tag}', 'Meeting Nettoyage ${tag}', current_date, current_date + 2) returning id
  )
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, 'cleanup-100-${tag}', '100 m', 'F', now() + interval '1 day', now() + interval '1 day'
    from c;
  insert into entries (event_id, athlete_id)
    select e.id, a.id from events e, athletes a
    where e.slug = 'cleanup-100-${tag}'
      and a.slug in (${list([...testSlugs, ...keptSlugs, predictedSlug])});
  insert into predictions (user_id, event_id, p1, p2, p3)
    select u.id, e.id, a1.id, a2.id, a3.id
    from (values ('00000000-0000-4000-9f00-000000002400'::uuid, 'result-0-${tag}'),
                 ('00000000-0000-4000-9f00-000000002402'::uuid, 'early-1-${tag}'),
                 ('00000000-0000-4000-9f00-000000002401'::uuid, '${predictedSlug}')) u(id, slug)
    join events e on e.slug = 'cleanup-100-${tag}'
    join athletes a1 on a1.slug = u.slug
    join athletes a2 on a2.slug = 'chain-smith'
    join athletes a3 on a3.slug = 'early-result';
  insert into score_events (user_id, event_id, competition_id, source, points, reason)
    select p.user_id, p.event_id, p.competition_id, 'prediction', 5, 'prediction'
    from predictions p join events e on e.id = p.event_id where e.slug = 'cleanup-100-${tag}';`;

const state = `select json_build_object(
  'athletes', (select coalesce(json_agg(slug), '[]') from athletes
               where slug in (${list([...testSlugs, ...keptSlugs, predictedSlug])})),
  'predictions', (select count(*) from predictions p join events e on e.id = p.event_id
                  where e.slug = 'cleanup-100-${tag}'),
  'points', (select count(*) from score_events s join events e on e.id = s.event_id
             where e.slug = 'cleanup-100-${tag}'));`;

it("the clean-up of pre-production knows the slugs the tests must use", () => {
  expect(athletesPart).toContain(TEST_ATHLETE);
});

// Like the other database tests: skipped without a local Supabase, unless the CI requires one.
const noDatabase = !process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.REQUIRE_SUPABASE_TESTS;

describe.skipIf(noDatabase)("the clean-up of the test athletes", () => {
  it("deletes them even when a demo player predicted one, and keeps the demo set and the others", () => {
    const output = sqlScript(`begin;\n${setUp}\n${athletesPart}\n${state}\nrollback;\n`);
    const left = JSON.parse(output.split("\n").find((line) => line.startsWith("{"))!) as {
      athletes: string[];
      predictions: number;
      points: number;
    };
    expect(left.athletes.sort()).toEqual([...keptSlugs, predictedSlug].sort());
    expect(left).toMatchObject({ predictions: 1, points: 1 });
  });
});
