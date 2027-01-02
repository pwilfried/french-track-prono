import { describe, expect, it } from "vitest";

import type { ProgramImportRepository } from "@/application/import-program-pdf";
import type { ProgramPlan } from "@/domain/program-plan";
import { isSameAthlete } from "@/domain/same-athlete";

/** Two sessions, an empty competition, a known athlete, and a way to predict on a final. */
export type ProgramImportWorld = {
  admin: ProgramImportRepository;
  player: ProgramImportRepository;
  competition: string;
  /** An empty indoor competition. */
  indoorCompetition: string;
  athleteId: string;
  /** The other spellings kept for an athlete. */
  spellings: (athleteId: string) => Promise<string[]>;
  /** A player names the athlete in their podium of the final (other entrants complete it). */
  predict: (slug: string, athleteId: string) => Promise<void>;
};

/** Contract of the ProgramImportRepository port, run against the in-memory fake AND Supabase. */
export function programImportRepositoryContract(
  name: string,
  world: () => Promise<ProgramImportWorld>,
) {
  describe(`ProgramImportRepository contract: ${name}`, () => {
    const start = "2099-06-28T17:45:00.000Z";
    const plan = (w: ProgramImportWorld, newName: string): ProgramPlan => ({
      events: [
        {
          slug: null,
          newSlug: `${w.competition}-m-800-m`,
          discipline: "800 m",
          gender: "M",
          startsAt: start,
          lockAt: "2099-06-28T17:40:00.000Z",
          move: false,
          entries: [{ athleteId: w.athleteId }, { new: 0 }],
          remove: [],
        },
      ],
      athletes: [
        {
          index: 0,
          name: newName,
          countryCode: "FRA",
          gender: "M",
          slug: newName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          team: false,
        },
      ],
    });
    const newName = () =>
      `Programme Contrat ${crypto
        .randomUUID()
        .replace(/[^a-f]/g, "")
        .slice(0, 8)}`;

    it("lets only an admin import, read and undo a program", async () => {
      const w = await world();
      expect(await w.player.import(w.competition, plan(w, newName()))).toBe("not_admin");
      expect(await w.player.finals(w.competition)).toBe("not_admin");
      expect(await w.player.undo(w.competition)).toBe("not_admin");
    });

    it("creates the finals, their entries and the new athletes, then undoes it all", async () => {
      const w = await world();
      const created = newName();
      expect(await w.admin.import(w.competition, plan(w, created))).toEqual({
        created: 1,
        updated: 0,
        entries: 2,
        athletes: 1,
      });
      const finals = await w.admin.finals(w.competition);
      if (finals === "not_admin") throw new Error("not admin");
      expect(finals.map((f) => [f.discipline, f.gender, f.startsAt, f.locked])).toEqual([
        ["800 m", "M", start, false],
      ]);
      expect(finals[0]!.entrants.map((a) => a.name).sort()).toContain(created);
      expect(await w.admin.import(w.competition, plan(w, newName()))).toBe("duplicate");

      expect(await w.admin.undo(w.competition)).toBe("undone");
      expect(await w.admin.finals(w.competition)).toEqual([]);
      expect(await w.admin.undo(w.competition)).toBe("unknown");
    });

    it("writes the marks of the plan on the files (#2921)", async () => {
      const w = await world();
      const created = newName();
      const first = plan(w, created);
      const marks = [
        { kind: "pr" as const, mark: "1:42.43" },
        { kind: "sb" as const, mark: "1:43.83" },
      ];
      first.events[0]!.entries = [{ athleteId: w.athleteId }, { new: 0, marks }];
      await w.admin.import(w.competition, first);

      const finals = await w.admin.finals(w.competition);
      if (finals === "not_admin") throw new Error("not admin");
      const { athleteId } = finals[0]!.entrants.find((a) => a.name === created)!;
      expect(await w.admin.marks(w.competition, [athleteId], ["800 m"])).toEqual([
        { athleteId, discipline: "800 m", pr: "1:42.43", sb: "1:43.83" },
      ]);
      expect(await w.admin.marks(w.competition, [athleteId], ["100 m"])).toEqual([]);

      expect(await w.admin.undo(w.competition)).toBe("undone");
      expect(await w.admin.marks(w.competition, [athleteId], ["800 m"])).toEqual([]);
    });

    it("keeps the marks of an indoor competition apart (#3342)", async () => {
      const w = await world();
      const created = newName();
      const first = plan(w, created);
      first.events[0]!.entries = [
        { athleteId: w.athleteId },
        { new: 0, marks: [{ kind: "sb", mark: "1:47.10" }] },
      ];
      await w.admin.import(w.indoorCompetition, first);

      const finals = await w.admin.finals(w.indoorCompetition);
      if (finals === "not_admin") throw new Error("not admin");
      const { athleteId } = finals[0]!.entrants.find((a) => a.name === created)!;
      expect(await w.admin.marks(w.indoorCompetition, [athleteId], ["800 m"])).toEqual([
        { athleteId, discipline: "800 m", pr: null, sb: "1:47.10" },
      ]);
      expect(await w.admin.marks(w.competition, [athleteId], ["800 m"])).toEqual([]);

      expect(await w.admin.undo(w.indoorCompetition)).toBe("undone");
      expect(await w.admin.marks(w.indoorCompetition, [athleteId], ["800 m"])).toEqual([]);
    });

    it("keeps the spelling linked to a known athlete, whole or not at all (#2924)", async () => {
      const w = await world();
      const spelt = (variant: string) => {
        const wanted = plan(w, newName());
        wanted.events[0]!.entries = [{ athleteId: w.athleteId, variant }];
        wanted.athletes = [];
        return wanted;
      };
      const spelling = newName();
      expect(await w.admin.import(w.competition, spelt("<b>"))).toBe("invalid");
      expect(await w.admin.import(w.competition, spelt(spelling))).toMatchObject({ entries: 1 });
      expect(await w.spellings(w.athleteId)).toContain(spelling);
      expect(await w.admin.undo(w.competition)).toBe("undone");
      expect(await w.spellings(w.athleteId)).not.toContain(spelling);
    });

    it("creates a country's relay teams one sex at a time, and never the same one twice", async () => {
      const w = await world();
      const name = newName();
      // An invented country of its own: a second team of a country and sex is refused.
      const letter = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
      const countryCode = `Q${letter()}${letter()}`;
      const relay = (gender: "M" | "F", distance: 100 | 400): ProgramPlan => {
        const { events, athletes } = plan(w, name);
        return {
          events: [
            {
              ...events[0]!,
              newSlug: `${w.competition}-${gender.toLowerCase()}-4x${distance}`,
              discipline: `Relais 4x${distance} m`,
              gender,
              entries: [{ new: 0 }],
            },
          ],
          athletes: [{ ...athletes[0]!, countryCode, gender, team: true }],
        };
      };
      const written = { created: 1, updated: 0, entries: 1, athletes: 1 };
      expect(await w.admin.import(w.competition, relay("M", 100))).toEqual(written);
      expect(await w.admin.import(w.competition, relay("F", 100))).toEqual(written);
      expect(await w.admin.import(w.competition, relay("M", 400))).toBe("duplicate");
      expect(await w.admin.undo(w.competition)).toBe("undone");
      expect(await w.admin.undo(w.competition)).toBe("undone");
    });

    it("compares the names of new athletes as isSameAthlete does (#2945)", async () => {
      const w = await world();
      const tag = newName();
      const both = (a: string, b: string, genders: ["M" | "F", "M" | "F"]): ProgramPlan => {
        const { events, athletes } = plan(w, tag);
        return {
          events: [
            { ...events[0]!, entries: [{ new: 0 }] },
            {
              ...events[0]!,
              newSlug: `${w.competition}-f-800-m`,
              gender: "F",
              entries: [{ new: 1 }],
            },
          ],
          athletes: [a, b].map((name, index) => ({
            ...athletes[0]!,
            index,
            name: `${name} ${tag}`,
            gender: genders[index]!,
          })),
        };
      };
      const pairs: [string, string, ["M" | "F", "M" | "F"]][] = [
        ["Li Wei", "Wei Li", ["M", "M"]],
        ["Sørensen", "Sorensen", ["M", "M"]],
        ["O'Brien", "OBrien", ["M", "M"]],
        ["Łukasz Weiß Æøđðþħıœŋŧ", "Lukasz Weiss aeoddthhioent", ["M", "M"]],
        ["Camille", "Camille", ["M", "M"]],
        ["Camille", "Camille", ["M", "F"]],
      ];
      const outcomes = [];
      for (const [a, b, genders] of pairs) {
        const wanted = both(a, b, genders);
        const outcome = await w.admin.import(w.competition, wanted);
        const [one, other] = wanted.athletes;
        expect(outcome === "duplicate").toBe(isSameAthlete(one!, other!));
        outcomes.push(typeof outcome === "string" ? outcome : outcome.athletes);
        if (typeof outcome !== "string") await w.admin.undo(w.competition);
      }
      expect(outcomes).toEqual([2, "duplicate", "duplicate", "duplicate", "duplicate", 2]);
    });

    it("reads every entrant of a program of more than 1,000 entries (#3339)", async () => {
      const w = await world();
      const tag = newName();
      const { events, athletes } = plan(w, tag);
      const running = ["100 m", "200 m", "400 m", "800 m", "1500 m", "5000 m", "10 000 m"];
      const finals = [...running, "Marathon", "Triple saut", "Décathlon"].flatMap((discipline, d) =>
        (["M", "F"] as const).map((gender) => ({
          ...events[0]!,
          newSlug: `${w.competition}-${gender.toLowerCase()}-${d}`,
          discipline,
          gender,
          entries: Array.from({ length: 55 }, (_, i) => ({ new: i })),
        })),
      );
      const crowd = Array.from({ length: 55 }, (_, i) => ({
        ...athletes[0]!,
        index: i,
        name: `Foule ${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))} ${tag}`,
        slug: `${athletes[0]!.slug}-${i}`,
      }));
      expect(await w.admin.import(w.competition, { events: finals, athletes: crowd })).toEqual({
        created: 20,
        updated: 0,
        entries: 1100,
        athletes: 55,
      });
      const read = await w.admin.finals(w.competition);
      if (read === "not_admin") throw new Error("not admin");
      expect(read.map((f) => new Set(f.entrants.map((a) => a.athleteId)).size)).toEqual(
        Array(20).fill(55),
      );
      expect(await w.admin.undo(w.competition)).toBe("undone");
    });

    it("refuses a final of more than 200 entrants, as the preview says (#3346)", async () => {
      const w = await world();
      const { events } = plan(w, newName());
      const entries = Array.from({ length: 201 }, () => ({ athleteId: w.athleteId }));
      const wanted = { events: [{ ...events[0]!, entries }], athletes: [] };
      expect(await w.admin.import(w.competition, wanted)).toBe("invalid");
    });

    it("refuses an unknown competition and the undo of a program someone predicted", async () => {
      const w = await world();
      expect(await w.admin.import(`${w.competition}-none`, plan(w, newName()))).toBe("unknown");
      await w.admin.import(w.competition, plan(w, newName()));
      const finals = await w.admin.finals(w.competition);
      if (finals === "not_admin") throw new Error("not admin");
      await w.predict(finals[0]!.slug, w.athleteId);
      const [read] = (await w.admin.finals(w.competition)) as typeof finals;
      expect(read!.entrants.find((a) => a.athleteId === w.athleteId)?.podiums).toBe(1);
      expect(await w.admin.undo(w.competition)).toBe("changed");
    });
  });
}
