import { describe, it } from "vitest";

import type { PentathlonAnswerSheet } from "@/application/pentathlon-answers";
import type { PentathlonAnswerType } from "@/domain/pentathlon";

import { sql } from "./contract/database";
import { pentathlonAnswersRepositoryContract } from "./contract/pentathlon-answers-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryPentathlonAnswersStore,
  createSupabasePentathlonAnswersRepository,
} from "./index";

const TYPES: PentathlonAnswerType[] = ["number", "country", "choice", "athlete", "yes_no"];
const CHOICES = ["Aucun", "Un seul"];

pentathlonAnswersRepositoryContract("in-memory fake", async () => {
  const pentathlon = (startsInHours: number) => {
    const startsAt = new Date(Date.now() + startsInHours * 3_600_000).toISOString();
    const [tavi, elea] = [
      { athleteId: crypto.randomUUID(), name: "Tavi Démo", countryCode: "JAM" },
      { athleteId: crypto.randomUUID(), name: "Éléa Démo", countryCode: "FRA" },
    ] as const;
    return {
      lockAt: startsAt,
      rankedAt: null,
      players: 1,
      questions: TYPES.map((answerType, i): PentathlonAnswerSheet["questions"][number] => ({
        id: crypto.randomUUID(),
        label: "Une question ?",
        answerType,
        help: null,
        choices: answerType === "choice" ? CHOICES : null,
        points: 1000,
        pointsPerGap: answerType === "number" ? 200 : null,
        rightAnswers: null,
        given: i === 0 ? ["6"] : [],
      })),
      athletes: [],
      entered: [tavi, elea],
      finals: [
        {
          family: "sprint" as const,
          startsAt,
          medallists: [
            { ...tavi, rank: 1, team: false },
            { ...elea, rank: 2, team: false },
          ],
        },
      ],
    };
  };
  const store = createInMemoryPentathlonAnswersStore({
    admins: ["adm"],
    competitions: { commence: pentathlon(-1), "a-venir": pentathlon(24), vide: null },
  });
  return {
    admin: store.session("adm"),
    player: store.session("ana"),
    lockedSlug: "commence",
    openSlug: "a-venir",
    emptySlug: "vide",
    pointsOfSix: async (questionId) => store.pointsOf(questionId)["6"] ?? null,
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  pentathlonAnswersRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const tag = crypto.randomUUID().slice(0, 8);
    sql(`insert into athletes (slug, name, country_code, gender)
      values ('right-tavi-${tag}', 'Tavi Démo', 'JAM', 'F'),
             ('right-elea-${tag}', 'Éléa Démo', 'FRA', 'F')`);
    const pentathlon = (slug: string, startsInHours: number) => {
      const startsAt = `now() + interval '${startsInHours} hours'`;
      sql(`with c as (
          insert into competitions (slug, name, starts_on, ends_on)
          values ('${slug}', 'Mondiaux ${tag}', current_date, current_date + 8) returning id
        )
        insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select id, '${slug}-100m', '100 m', 'F', ${startsAt}, ${startsAt} from c`);
      sql(`with n as (
          insert into entries (event_id, athlete_id)
          select e.id, a.id from events e, athletes a
          where e.slug = '${slug}-100m' and a.slug like 'right-%-${tag}' returning event_id, athlete_id
        )
        select count(*) from n`);
      sql(`insert into results (event_id, athlete_id, rank)
        select e.id, a.id, case when a.country_code = 'JAM' then 1 else 2 end
        from events e, athletes a
        where e.slug = '${slug}-100m' and a.slug like 'right-%-${tag}'`);
      sql(`insert into pentathlons (competition_id, opens_on)
        select id, current_date - 2 from competitions where slug = '${slug}'`);
      sql(`insert into bonus_questions (competition_id, position, label, answer_type, choices,
                                       points, points_per_gap)
        select c.id, t.n, 'Une question ?', t.type,
               case when t.type = 'choice' then array['${CHOICES.join("','")}'] end, 1000,
               case when t.type = 'number' then 200 end
        from competitions c, unnest(array['${TYPES.join("','")}']) with ordinality t(type, n)
        where c.slug = '${slug}'`);
      sql(`update pentathlons set published_at = now()
        where competition_id = (select id from competitions where slug = '${slug}')`);
      sql(`insert into bonus_answers (question_id, user_id, answer)
        select q.id, '${player.userId}', '6' from bonus_questions q
        join competitions c on c.id = q.competition_id
        where c.slug = '${slug}' and q.position = 1`);
    };
    const [lockedSlug, openSlug, emptySlug] = ["locked", "open", "empty"].map(
      (kind) => `right-${kind}-${tag}`,
    ) as [string, string, string];
    pentathlon(lockedSlug, -1);
    pentathlon(openSlug, 24);
    sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${emptySlug}', 'Meeting ${tag}', current_date, current_date)`);
    return {
      admin: createSupabasePentathlonAnswersRepository(admin.client),
      player: createSupabasePentathlonAnswersRepository(player.client),
      lockedSlug,
      openSlug,
      emptySlug,
      pointsOfSix: async (questionId) => {
        const points = sql(`select points_awarded from bonus_answers
          where question_id = '${questionId}' and answer = '6'`);
        return points === "" ? null : Number(points);
      },
    };
  });
} else {
  describe("Supabase pentathlon answers repository", () => {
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
