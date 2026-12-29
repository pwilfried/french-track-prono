import { describe, it } from "vitest";

import type { ManagerRuleSet } from "@/application/manager-rules";

import type { ManagerLeagueRepository } from "@/application/manager-leagues";
import { lockSharedRow, managerSeasonCompetitions, sql } from "./contract/database";
import { managerLeagueRepositoryContract } from "./contract/manager-league-repository.contract";
import { signedInPlayer, TEST_OUTFIT } from "./contract/test-player";
import { createInMemoryManagerLeagueStore, createSupabaseManagerLeagueRepository } from "./index";

managerLeagueRepositoryContract("in-memory fake", async () => {
  const rules: { current: ManagerRuleSet } = {
    current: {
      rules: {
        budget: 100,
        minTeamSize: 1,
        quotas: [{ family: "sprint", min: 1, minPerSex: 0, maxPerSex: 1 }],
        lineup: { max: 4, perFamily: 1, bench: 0 },
        tablesDivisor: 10,
        rounds: { firstHours: 48, longRounds: 2, nextHours: 24 },
        bonuses: {
          first: 10,
          second: 6,
          third: 3,
          personal_best: 5,
          season_best: 3,
          national_record: 10,
          area_record: 15,
          world_record: 25,
        },
        pricing: {
          curve: { a: 2, b: 111.6, cap: 45 },
          participation: {
            minFactor: 0.4,
            maxFactor: 1.2,
            fullRate: 0.5,
            unknownFactor: 0.8,
          },
          oldMarkPenalty: 0.05,
          unfitFactor: 0.5,
        },
      },
      competitionSlugs: [],
    },
  };
  const competitions = Array.from({ length: 10 }, (_, i) => ({
    id: `c${i + 1}`,
    name: `Saison Manager ${i + 1}`,
    firstEventAt: `2030-${String(i + 1).padStart(2, "0")}-15T18:00:00.000Z`,
    city: i === 0 ? "Oslo" : null,
    scope: "international" as const,
    venue: "outdoor" as const,
    level: i === 0 ? "continental-tour-gold" : null,
  }));
  const store = createInMemoryManagerLeagueStore(rules, competitions);
  return {
    competitionIds: competitions.map((c) => c.id),
    creator: store.session({
      userId: "u1",
      pseudo: "Créatrice",
      outfit: TEST_OUTFIT,
    }),
    creatorId: "u1",
    other: store.session({
      userId: "u2",
      pseudo: "Autre",
      outfit: TEST_OUTFIT,
    }),
    setBudget: async (budget) => {
      rules.current = { ...rules.current, rules: { ...rules.current.rules, budget } };
    },
    setRounds: async (rounds) => {
      rules.current = { ...rules.current, rules: { ...rules.current.rules, rounds } };
    },
    openMercato: async (id) => store.openMercato(id),
    removeOther: async (id) => store.removeMember(id, "u2"),
    earlyCompetition: async () => {
      const early = {
        ...competitions[1]!,
        id: "early",
        name: "Saison Manager 0",
        firstEventAt: "2029-12-15T18:00:00.000Z",
      };
      competitions.push(early);
      return {
        id: early.id,
        start: async () => void (early.firstEventAt = new Date(Date.now() - 60_000).toISOString()),
      };
    },
    restore: async () => {},
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  managerLeagueRepositoryContract("Supabase (local)", async () => {
    const [creator, other] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    // The rules are one row, also changed by the Manager rule tests: the first change takes it
    // (and notes the values to put back), restore() frees it.
    let held: { budget: string; rounds: string; unlock: () => void } | null = null;
    const write = (key: "budget" | "rounds", value: string) =>
      void sql(`update manager_rules set rules = jsonb_set(rules, '{${key}}', '${value}')`);
    const change = async (key: "budget" | "rounds", value: string) => {
      if (!held) {
        const unlock = await lockSharedRow("manager_rules");
        held = {
          budget: sql("select rules -> 'budget' from manager_rules"),
          rounds: sql("select rules -> 'rounds' from manager_rules"),
          unlock,
        };
      }
      write(key, value);
    };
    let early: string | null = null;
    // The Manager rule tests replace the eligible competitions for a while: make them eligible
    // again right before each choice.
    const makeEligible = () => {
      managerSeasonCompetitions();
      if (early) {
        sql(`insert into manager_competitions (competition_id) values ('${early}')
             on conflict do nothing`);
      }
    };
    const eligibleAgain = (repo: ManagerLeagueRepository): ManagerLeagueRepository => ({
      ...repo,
      availableCompetitions: () => (makeEligible(), repo.availableCompetitions()),
      create: (...args) => (makeEligible(), repo.create(...args)),
      setCompetitions: (...args) => (makeEligible(), repo.setCompetitions(...args)),
    });
    return {
      competitionIds: managerSeasonCompetitions(10),
      creator: eligibleAgain(createSupabaseManagerLeagueRepository(creator.client)),
      creatorId: creator.userId,
      other: createSupabaseManagerLeagueRepository(other.client),
      setBudget: (budget) => change("budget", String(budget)),
      setRounds: (rounds) => change("rounds", JSON.stringify(rounds)),
      openMercato: async (id) =>
        void sql(`update manager_leagues set mercato_opened_at = now() where id = '${id}'`),
      removeOther: async (id) =>
        void sql(`delete from manager_members
                  where league_id = '${id}' and user_id = '${other.userId}'`),
      earlyCompetition: async () => {
        const id = sql(`insert into competitions (slug, name, starts_on, ends_on)
          values ('test-manager-early-${crypto.randomUUID().slice(0, 8)}', 'Saison Manager 0',
                  '2029-12-15', '2029-12-15') returning id`);
        early = id;
        return {
          id,
          start: async () =>
            void sql(`update competitions set starts_on = current_date - 2, ends_on = current_date + 1
                      where id = '${id}'`),
        };
      },
      restore: async () => {
        if (early) sql(`delete from competitions where id = '${early}'`);
        early = null;
        if (!held) return;
        try {
          write("budget", held.budget);
          write("rounds", held.rounds);
        } finally {
          held.unlock();
          held = null;
        }
      },
    };
  });
} else {
  describe("Supabase Manager league repository", () => {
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
