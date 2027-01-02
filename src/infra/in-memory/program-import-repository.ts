import type { CompetitionVenue } from "@/domain/competition";
import type { ProgramImportRepository } from "@/application/import-program-pdf";
import type { EventGender } from "@/domain/event";
import { MAX_PROGRAM_FINALS, type CatalogueMarks, type ExistingFinal } from "@/domain/program-plan";
import { isSameAthlete } from "@/domain/same-athlete";
import { MAX_START_LIST } from "@/domain/start-list";

import { isValidSpelling, keepSpelling } from "./new-athlete";

type Athlete = {
  athleteId: string;
  name: string;
  countryCode: string;
  gender?: EventGender;
  team?: boolean;
  variants?: string[];
};
type Final = {
  slug: string;
  discipline: string;
  gender: EventGender;
  startsAt: string;
  lockAt: string;
  entrants: string[];
};
type FileMarks = CatalogueMarks & { surface: CompetitionVenue };
type Line = {
  competition: string;
  created: string[];
  added: { slug: string; athleteId: string }[];
  before: Final[];
  athletes: string[];
  spellings: { athleteId: string; name: string }[];
  marks: FileMarks[];
  undone: boolean;
};

/** Test double of the ProgramImportRepository port: one store, a session per player. */
export function createInMemoryProgramImportStore(known: Athlete[]) {
  const catalogue = known.map((a) => ({ ...a }));
  const programs = new Map<string, Final[]>();
  const podiums = new Map<string, number>();
  const lines: Line[] = [];
  const venues = new Map<string, CompetitionVenue>();
  let files: FileMarks[] = [];
  let next = 0;
  const allSlugs = () => [...programs.values()].flat().map((f) => f.slug);
  return {
    /** A competition with no event yet. */
    addCompetition(slug: string, venue: CompetitionVenue = "outdoor") {
      venues.set(slug, venue);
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
        async marks(competition, athleteIds, disciplines) {
          return files
            .filter(
              (f) =>
                f.surface === venues.get(competition) &&
                athleteIds.includes(f.athleteId) &&
                disciplines.includes(f.discipline),
            )
            .map(({ athleteId, discipline, pr, sb }) => ({ athleteId, discipline, pr, sb }));
        },
        async import(competition, plan) {
          if (!options.isAdmin) return "not_admin";
          const finals = programs.get(competition);
          if (!finals) return "unknown";
          if (plan.events.length === 0 || plan.events.length > MAX_PROGRAM_FINALS) return "invalid";
          if (plan.events.some((e) => e.entries.length > MAX_START_LIST)) return "invalid";
          const spellings = plan.events
            .flatMap((e) => e.entries)
            .flatMap((x) => ("variant" in x && x.variant !== undefined ? [x.variant] : []));
          if (!spellings.every(isValidSpelling)) return "invalid";
          const before = structuredClone(finals);
          const twice = plan.athletes.some((a, i) =>
            [...catalogue, ...plan.athletes.slice(0, i)].some((known) => isSameAthlete(a, known)),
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
            spellings: [],
            marks: structuredClone(files),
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
              if ("variant" in entry && entry.variant !== undefined) {
                const spelling = { athleteId: id, name: entry.variant };
                if (keepSpelling(catalogue, id, entry.variant)) line.spellings.push(spelling);
              }
              for (const { kind, mark } of entry.marks ?? []) {
                const surface = venues.get(competition)!;
                let file = files.find(
                  (f) =>
                    f.athleteId === id && f.discipline === e.discipline && f.surface === surface,
                );
                if (!file) {
                  files.push(
                    (file = {
                      athleteId: id,
                      discipline: e.discipline,
                      surface,
                      pr: null,
                      sb: null,
                    }),
                  );
                }
                file[kind] = mark;
              }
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
          files = line.marks;
          for (const { athleteId, name } of line.spellings) {
            const athlete = catalogue.find((a) => a.athleteId === athleteId);
            if (athlete) athlete.variants = athlete.variants?.filter((v) => v !== name);
          }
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
