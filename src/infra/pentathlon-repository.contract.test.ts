import { describe, it } from "vitest";

import type { PentathlonQuestion } from "@/domain/pentathlon";

import { sql } from "./contract/database";
import { pentathlonRepositoryContract } from "./contract/pentathlon-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryPentathlonStore, createSupabasePentathlonRepository } from "./index";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const question = (over: Partial<PentathlonQuestion>): PentathlonQuestion => ({
  label: "Une question ?",
  answerType: "yes_no",
  help: null,
  choices: null,
  points: 1000,
  pointsPerGap: null,
  ...over,
});
const QUESTIONS = [
  question({
    label: "Combien de médailles ?",
    answerType: "number",
    help: "Relais compris.",
    pointsPerGap: 200,
  }),
  question({ answerType: "choice", choices: ["Aucun", "Un seul"] }),
  question({ answerType: "athlete" }),
  question({ answerType: "family" }),
  question({ answerType: "yes_no" }),
];

pentathlonRepositoryContract("in-memory fake", async () => {
  const pentathlon = (opensInDays: number, lockInDays: number) => ({
    opensAt: inDays(opensInDays),
    lockAt: inDays(lockInDays),
    questions: QUESTIONS.map((q) => ({ ...q, id: crypto.randomUUID() })),
    athletes: [
      { name: "Tavi Démo", countryCode: "JAM" },
      { name: "Éléa Démo", countryCode: "FRA" },
    ].map((a) => ({ ...a, athleteId: crypto.randomUUID(), disciplines: ["100 m"] })),
  });
  const store = createInMemoryPentathlonStore({
    competitions: { "mondiaux-ouverts": pentathlon(-2, 5), "mondiaux-a-venir": pentathlon(30, 60) },
  });
  return {
    ana: store.session("ana"),
    bob: store.session("bob"),
    openSlug: "mondiaux-ouverts",
    soonSlug: "mondiaux-a-venir",
    moveFirstEvent: async (startsAt) => store.moveFirstEvent("mondiaux-ouverts", startsAt),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  pentathlonRepositoryContract("Supabase (local)", async () => {
    const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const tag = crypto.randomUUID().slice(0, 8);
    const pentathlon = (slug: string, opensInDays: number, startsInDays: number) => {
      sql(`with c as (
          insert into competitions (slug, name, starts_on, ends_on)
          values ('${slug}', 'Mondiaux ${tag}', current_date + ${startsInDays},
                  current_date + ${startsInDays}) returning id
        )
        insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select id, '${slug}-100m', '100 m', 'F', now() + interval '${startsInDays} days',
               now() + interval '${startsInDays} days' from c`);
      sql(`insert into pentathlons (competition_id, opens_on)
        select id, current_date + (${opensInDays}) from competitions where slug = '${slug}'`);
      QUESTIONS.forEach((q, i) =>
        sql(`insert into bonus_questions (competition_id, position, label, answer_type, help,
                                         choices, points, points_per_gap)
          select id, ${i + 1}, '${q.label}', '${q.answerType}',
                 ${q.help ? `'${q.help}'` : "null"},
                 ${q.choices ? `array['${q.choices.join("','")}']` : "null"}, ${q.points},
                 ${q.pointsPerGap ?? "null"}
          from competitions where slug = '${slug}'`),
      );
      sql(`update pentathlons set published_at = now()
        where competition_id = (select id from competitions where slug = '${slug}')`);
    };
    const openSlug = `penta-open-${tag}`;
    const soonSlug = `penta-soon-${tag}`;
    pentathlon(openSlug, -2, 5);
    pentathlon(soonSlug, 30, 60);
    sql(`with a as (
        insert into athletes (slug, name, country_code, gender, manager_price)
        values ('elea-${tag}', 'Éléa Démo', 'FRA', 'F', 10),
               ('tavi-${tag}', 'Tavi Démo', 'JAM', 'F', 90) returning id
      )
      insert into entries (event_id, athlete_id)
      select e.id, a.id from a, events e where e.slug = '${openSlug}-100m'`);
    return {
      ana: createSupabasePentathlonRepository(ana.client),
      bob: createSupabasePentathlonRepository(bob.client),
      openSlug,
      soonSlug,
      moveFirstEvent: async (startsAt) => {
        sql(`update events set starts_at = '${startsAt}', lock_at = '${startsAt}'
          where slug = '${openSlug}-100m'`);
      },
    };
  });
} else {
  describe("Supabase pentathlon repository", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
