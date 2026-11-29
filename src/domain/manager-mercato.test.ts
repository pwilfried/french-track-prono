import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  canRecruit,
  completeTeams,
  complementPick,
  autoClosures,
  closeMineProblem,
  mercatoEnd,
  type Recruiter,
} from "./manager-mercato";
import type { ManagerFamily, ManagerSex, TeamQuota } from "./manager-rules";

const at = (iso: string) => `2027-01-0${iso}T12:00:00.000Z`;
const player = (
  userId: string,
  left: number,
  state: Partial<Pick<Recruiter, "compliant" | "done">> = {},
): Recruiter => ({ userId, left, compliant: true, done: false, ...state });

describe("canRecruit", () => {
  it("is true while the credits left pay for the cheapest free athlete", () => {
    expect(canRecruit(player("u1", 10), { cheapestFree: 10 })).toBe(true);
  });

  it("stops recruiting when the budget pays for no free athlete", () => {
    expect(canRecruit(player("u1", 9), { cheapestFree: 10 })).toBe(false);
  });

  it("is false when no athlete is free any more", () => {
    expect(canRecruit(player("u1", 100), { cheapestFree: null })).toBe(false);
  });
});

describe("closeMineProblem", () => {
  it("lets a player whose team is compliant close their own mercato", () => {
    expect(closeMineProblem(player("u1", 40))).toBeNull();
  });

  it("refuses a player whose team is not compliant", () => {
    expect(closeMineProblem(player("u1", 40, { compliant: false }))).toBe("team_not_compliant");
  });

  it("refuses a player who already closed their mercato", () => {
    expect(closeMineProblem(player("u1", 40, { done: true }))).toBe("mercato_done");
  });
});

describe("autoClosures", () => {
  it("closes by itself the mercato of a compliant player who cannot recruit any more", () => {
    expect(
      autoClosures({ cheapestFree: 10, players: [player("u1", 5), player("u2", 40)] }),
    ).toEqual([{ userId: "u1", complete: false }]);
  });

  it("completes at once the team of a non-compliant player who cannot recruit any more", () => {
    expect(
      autoClosures({
        cheapestFree: 10,
        players: [player("u1", 5, { compliant: false }), player("u2", 40, { compliant: false })],
      }),
    ).toEqual([{ userId: "u1", complete: true }]);
  });

  it("closes every open mercato once no athlete is free any more", () => {
    expect(
      autoClosures({
        cheapestFree: null,
        players: [player("u1", 50), player("u2", 50, { compliant: false })],
      }),
    ).toEqual([
      { userId: "u1", complete: false },
      { userId: "u2", complete: true },
    ]);
  });

  it("leaves out the players who already closed their mercato", () => {
    expect(autoClosures({ cheapestFree: 10, players: [player("u1", 0, { done: true })] })).toEqual(
      [],
    );
  });
});

describe("mercatoEnd", () => {
  const deadline = at("5");

  it("ends the mercato once every player has closed theirs, before the deadline", () => {
    const players = [player("u1", 0, { done: true }), player("u2", 30, { done: true })];
    expect(mercatoEnd({ players, deadline, now: at("2") })).toBe("all_done");
  });

  it("keeps the mercato open while one player is still in it", () => {
    const players = [player("u1", 0, { done: true }), player("u2", 30)];
    expect(mercatoEnd({ players, deadline, now: at("2") })).toBeNull();
  });

  it("ends the mercato at the deadline, players still in it or not", () => {
    const players = [player("u1", 30), player("u2", 30)];
    expect(mercatoEnd({ players, deadline, now: at("5") })).toBe("deadline");
    expect(mercatoEnd({ players, deadline: null, now: at("9") })).toBeNull();
  });
});

describe("complementPick", () => {
  const throws = (min: number, minPerSex: number, maxPerSex = 2): TeamQuota => ({
    family: "throws",
    min,
    minPerSex,
    maxPerSex,
  });
  const free = (id: string, sex: ManagerSex, family: ManagerFamily, price: number) => ({
    id,
    sex,
    family,
    price,
  });

  it("gives a woman thrower to a team without one, though it is at its minimum size", () => {
    const rules = { minTeamSize: 1, quotas: [throws(1, 1)] };
    const team = { left: 100, athletes: [{ sex: "M" as const, family: "throws" as const }] };
    const pick = complementPick(
      rules,
      team,
      [free("a", "M", "throws", 10), free("b", "F", "throws", 30)],
      0,
    );
    expect(pick).toEqual({ athlete: free("b", "F", "throws", 30), amount: 30 });
  });

  it("fills the minimum of each sex before the minimum of the family, then the size", () => {
    const rules = {
      minTeamSize: 5,
      quotas: [throws(2, 0), { family: "jumps" as const, min: 1, minPerSex: 1, maxPerSex: 2 }],
    };
    const athletes = [
      free("t", "M", "throws", 10),
      free("j", "F", "jumps", 10),
      free("s", "F", "sprint", 10),
    ];
    const team = { left: 100, athletes: [] };
    expect(complementPick(rules, team, athletes, 0.99)?.athlete.id).toBe("j");
    const withJumper = { left: 90, athletes: [{ sex: "F" as const, family: "jumps" as const }] };
    expect(complementPick(rules, withJumper, athletes.slice(0, 1), 0.99)?.athlete.id).toBe("t");
  });

  it("takes the cheapest of those who fill the gap when the budget is tight", () => {
    const rules = { minTeamSize: 2, quotas: [throws(2, 1, 1)] };
    const athletes = [
      free("m1", "M", "throws", 50),
      free("w1", "F", "throws", 30),
      free("w2", "F", "throws", 40),
      free("m2", "M", "throws", 20),
    ];
    // Two athletes still missing: 50 credits keep 20 for the cheapest after this one.
    const picks = [0, 0.5, 0.99].map(
      (draw) => complementPick(rules, { left: 50, athletes: [] }, athletes, draw)?.athlete.id,
    );
    expect(new Set(picks)).toEqual(new Set(["m2", "w1"]));
    const last = complementPick(
      rules,
      { left: 20, athletes: [{ sex: "F", family: "throws" }] },
      athletes.filter((a) => a.sex === "M"),
      0.99,
    );
    expect(last).toEqual({ athlete: free("m2", "M", "throws", 20), amount: 20 });
  });

  it("gives the athlete for 0 credits when even the cheapest is over the credits left", () => {
    const rules = { minTeamSize: 1, quotas: [throws(1, 1, 1)] };
    const pick = complementPick(
      rules,
      { left: 10, athletes: [{ sex: "M", family: "throws" }] },
      [free("w1", "F", "throws", 30), free("w2", "F", "throws", 40)],
      0.99,
    );
    expect(pick).toEqual({ athlete: free("w1", "F", "throws", 30), amount: 0 });
  });

  it("completes the size only with athletes the credits pay", () => {
    const rules = { minTeamSize: 3, quotas: [throws(0, 0)] };
    const athletes = [free("a", "M", "throws", 30), free("b", "F", "throws", 10)];
    expect(complementPick(rules, { left: 20, athletes: [] }, athletes, 0)?.athlete.id).toBe("b");
    expect(complementPick(rules, { left: 5, athletes: [] }, athletes, 0)).toBeNull();
  });

  it("gives nothing to a compliant team at its minimum size", () => {
    const rules = { minTeamSize: 1, quotas: [throws(1, 0)] };
    const team = { left: 100, athletes: [{ sex: "F" as const, family: "throws" as const }] };
    expect(complementPick(rules, team, [free("a", "M", "throws", 1)], 0)).toBeNull();
  });

  it("never gives an athlete of a sex at its maximum or of a family without a quota", () => {
    const rules = { minTeamSize: 3, quotas: [throws(0, 0, 1)] };
    const team = { left: 100, athletes: [{ sex: "F" as const, family: "throws" as const }] };
    const athletes = [free("w", "F", "throws", 1), free("j", "M", "jumps", 1)];
    expect(complementPick(rules, team, athletes, 0)).toBeNull();
  });
});

describe("completeTeams", () => {
  const families: ManagerFamily[] = ["sprint", "distance", "jumps", "throws"];
  const quota = fc.record({
    min: fc.integer({ min: 0, max: 3 }),
    minPerSex: fc.integer({ min: 0, max: 2 }),
    maxPerSex: fc.integer({ min: 2, max: 3 }),
  });
  const league = fc.record({
    minTeamSize: fc.integer({ min: 1, max: 12 }),
    quotas: fc.tuple(quota, quota, quota, quota),
    teams: fc.array(
      fc.record({
        left: fc.integer({ min: 0, max: 100 }),
        athletes: fc.array(
          fc.record({
            sex: fc.constantFrom<ManagerSex>("F", "M"),
            family: fc.constantFrom(...families),
          }),
          { maxLength: 4 },
        ),
      }),
      { minLength: 1, maxLength: 4 },
    ),
    free: fc.array(
      fc.record({
        sex: fc.constantFrom<ManagerSex>("F", "M"),
        family: fc.constantFrom(...families),
        price: fc.integer({ min: 1, max: 60 }),
      }),
      { maxLength: 40 },
    ),
    seed: fc.integer(),
  });

  it("leaves every team compliant unless no eligible athlete is left for what it misses", () => {
    fc.assert(
      fc.property(league, (l) => {
        const rules = {
          minTeamSize: l.minTeamSize,
          quotas: l.quotas.map((q, i) => ({ ...q, family: families[i]! })),
        };
        const teams = l.teams.map((t, i) => ({ userId: `u${i}`, ...t }));
        const free = l.free.map((a, i) => ({ id: `a${String(i).padStart(2, "0")}`, ...a }));
        let seed = l.seed;
        const random = () => {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          return seed / 0x80000000;
        };
        const awards = completeTeams(rules, teams, free, random);
        const given = new Set(awards.map((a) => a.athleteId));
        const left = free.filter((a) => !given.has(a.id));
        for (const team of teams) {
          const mine = awards.filter((a) => a.userId === team.userId);
          const athletes = [
            ...team.athletes,
            ...mine.map((a) => free.find((f) => f.id === a.athleteId)!),
          ];
          const n = (family: ManagerFamily, sex?: ManagerSex) =>
            athletes.filter((a) => a.family === family && (!sex || a.sex === sex)).length;
          const fits = (a: (typeof free)[number]) => {
            const q = rules.quotas.find((x) => x.family === a.family)!;
            return n(a.family, a.sex) < q.maxPerSex;
          };
          for (const q of rules.quotas) {
            for (const sex of ["F", "M"] as const) {
              if (n(q.family, sex) < q.minPerSex) {
                expect(left.some((a) => a.family === q.family && a.sex === sex && fits(a))).toBe(
                  false,
                );
              }
            }
            if (n(q.family) < q.min) {
              expect(left.some((a) => a.family === q.family && fits(a))).toBe(false);
            }
          }
          const spent = mine.reduce((sum, a) => sum + a.amount, 0);
          expect(spent).toBeLessThanOrEqual(team.left);
        }
      }),
    );
  });

  it("gives every team one athlete in turn, by user id", () => {
    const rules = {
      minTeamSize: 2,
      quotas: [{ family: "throws" as const, min: 0, minPerSex: 0, maxPerSex: 2 }],
    };
    const free = ["a", "b", "c", "d"].map((id) => ({
      id,
      sex: "F" as const,
      family: "throws" as const,
      price: 1,
    }));
    const awards = completeTeams(
      rules,
      [
        { userId: "u2", left: 10, athletes: [] },
        { userId: "u1", left: 10, athletes: [] },
      ],
      free,
      () => 0,
    );
    expect(awards).toEqual([
      { userId: "u1", athleteId: "a", amount: 1 },
      { userId: "u2", athleteId: "b", amount: 1 },
      { userId: "u1", athleteId: "c", amount: 1 },
      { userId: "u2", athleteId: "d", amount: 1 },
    ]);
  });
});
