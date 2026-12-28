import type { ProgramImportRepository } from "@/application/import-program-pdf";
import type { EventGender } from "@/domain/event";
import type { ExistingFinal, NewAthlete } from "@/domain/program-plan";
import { nameKey } from "@/domain/start-list-import";

type Athlete = {
  athleteId: string;
  name: string;
  countryCode: string;
  gender?: EventGender;
  team?: boolean;
};
type Final = {
  slug: string;
  discipline: string;
  gender: EventGender;
  startsAt: string;
  lockAt: string;
  entrants: string[];
};
type Line = {
  competition: string;
  created: string[];
  added: { slug: string; athleteId: string }[];
  before: Final[];
  athletes: string[];
  undone: boolean;
};

/** As admin_create_athletes: two teams are compared by sex, then country or name; others by name. */
function isDuplicate(a: NewAthlete, known: Omit<Athlete, "athleteId">): boolean {
  const sameName = nameKey(a.name) === nameKey(known.name);
  return a.team && known.team
    ? a.gender === known.gender && (sameName || a.countryCode === known.countryCode)
    : sameName;
}

/** Test double of the ProgramImportRepository port: one store, a session per player. */
export function createInMemoryProgramImportStore(known: Athlete[]) {
  const catalogue = [...known];
  const programs = new Map<string, Final[]>();
  const podiums = new Map<string, number>();
  const lines: Line[] = [];
  let next = 0;
  const allSlugs = () => [...programs.values()].flat().map((f) => f.slug);
  return {
    /** A competition with no event yet. */
    addCompetition(slug: string) {
      programs.set(slug, []);
    },
    /** A player names this athlete in their podium of the final. */
    predict(slug: string, athleteId: string) {
      podiums.set(`${slug}:${athleteId}`, (podiums.get(`${slug}:${athleteId}`) ?? 0) + 1);
    },
    /** The athletes known, created ones included. */
    catalogue: () => [...catalogue],
    session(options: { isAdmin: boolean }): ProgramImportRepository {
      return {
        async finals(competition) {
          if (!options.isAdmin) return "not_admin";
          return (programs.get(competition) ?? []).map((f): ExistingFinal => ({
            slug: f.slug,
            discipline: f.discipline,
            gender: f.gender,
            startsAt: f.startsAt,
            locked: Date.parse(f.lockAt) <= Date.now(),
            entrants: f.entrants.map((id) => {
              const a = catalogue.find((c) => c.athleteId === id)!;
              return {
                athleteId: id,
                name: a.name,
                countryCode: a.countryCode,
                podiums: podiums.get(`${f.slug}:${id}`) ?? 0,
              };
            }),
          }));
        },
        async import(competition, plan) {
          if (!options.isAdmin) return "not_admin";
          const finals = programs.get(competition);
          if (!finals) return "unknown";
          if (plan.events.length === 0 || plan.events.length > 100) return "invalid";
          const before = structuredClone(finals);
          const twice = plan.athletes.some((a, i) =>
            [...catalogue, ...plan.athletes.slice(0, i)].some((known) => isDuplicate(a, known)),
          );
          if (twice) return "duplicate";
          for (const e of plan.events) {
            if (
              e.slug === null &&
              finals.some((f) => f.discipline === e.discipline && f.gender === e.gender)
            ) {
              return "duplicate";
            }
            for (const id of e.remove) {
              if (e.slug && (podiums.get(`${e.slug}:${id}`) ?? 0) > 0) return "in_podium";
            }
          }
          const made = plan.athletes.map((a) => {
            const athlete = {
              athleteId: `new-${++next}`,
              name: a.name,
              countryCode: a.countryCode,
              gender: a.gender,
              team: a.team,
            };
            catalogue.push(athlete);
            return athlete.athleteId;
          });
          const line: Line = {
            competition,
            created: [],
            added: [],
            before,
            athletes: made,
            undone: false,
          };
          let entries = 0;
          let updated = 0;
          for (const e of plan.events) {
            let final = e.slug ? finals.find((f) => f.slug === e.slug) : undefined;
            if (e.slug && !final) return "invalid";
            if (final && Date.parse(final.lockAt) <= Date.now()) continue;
            if (final) {
              updated++;
              if (e.move) Object.assign(final, { startsAt: e.startsAt, lockAt: e.lockAt });
              final.entrants = final.entrants.filter((id) => !e.remove.includes(id));
            } else {
              let slug = e.newSlug;
              for (let n = 2; allSlugs().includes(slug); n++) slug = `${e.newSlug}-${n}`;
              final = {
                slug,
                discipline: e.discipline,
                gender: e.gender,
                startsAt: e.startsAt,
                lockAt: e.lockAt,
                entrants: [],
              };
              finals.push(final);
              line.created.push(slug);
            }
            for (const entry of e.entries) {
              const id = "new" in entry ? made[entry.new] : entry.athleteId;
              if (!id) return "invalid";
              if (final.entrants.includes(id)) continue;
              final.entrants.push(id);
              entries++;
              if (e.slug) line.added.push({ slug: final.slug, athleteId: id });
            }
          }
          lines.push(line);
          return { created: line.created.length, updated, entries, athletes: made.length };
        },
        async undo(competition) {
          if (!options.isAdmin) return "not_admin";
          const line = lines.filter((l) => l.competition === competition && !l.undone).at(-1);
          if (!line) return "unknown";
          const predicted = [...podiums.keys()].some(
            (k) =>
              line.created.some((slug) => k.startsWith(`${slug}:`)) ||
              line.added.some((a) => k === `${a.slug}:${a.athleteId}`),
          );
          if (predicted) return "changed";
          programs.set(competition, line.before);
          const used = new Set([...programs.values()].flat().flatMap((f) => f.entrants));
          for (const id of line.athletes) {
            const at = catalogue.findIndex((a) => a.athleteId === id);
            if (at >= 0 && !used.has(id)) catalogue.splice(at, 1);
          }
          line.undone = true;
          return "undone";
        },
      };
    },
  };
}
