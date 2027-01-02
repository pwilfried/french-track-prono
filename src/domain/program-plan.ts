import { eventSlug } from "./competition";
import { parseMark } from "./discipline";
import type { EventGender } from "./event";
import { isNationCode } from "./nation";
import { disciplineKey, isBetter, isNearName, type MatchedFinal } from "./program-match";
import type { ScheduledEvent } from "./program-time";
import { COUNTRY_SKIP, relayTeamName } from "./relay-country";
import { catalogueKey, isSameAthlete, type ComparedAthlete } from "./same-athlete";
import { athleteSlug, newSpelling, type ImportLine } from "./start-list-import";

/** A final already in the competition, compared with a new version of the PDF. */
export type ExistingFinal = {
  slug: string;
  discipline: string;
  gender: EventGender;
  startsAt: string;
  /** Predictions are closed: the event no longer changes. */
  locked: boolean;
  /** Who is on its start list, and how many podiums of players name them. */
  entrants: { athleteId: string; name: string; countryCode: string; podiums: number }[];
};

/** What the admin settled on the preview. The server checks it all again. */
export type ProgramChoices = {
  /** The stadium's time zone; "" until the admin picks one. */
  zone: string;
  /** Indexes of the events where each next day starts. */
  cuts: number[];
  /** Indexes of the events left out (unknown discipline, no time). */
  ignored: number[];
  /** Near names, "event:line" → the athlete linked, or "new" to create one. */
  names: Record<string, string>;
  /** An existing final whose time changed: keep the old one, or take the new one. */
  times: Record<string, "keep" | "take">;
  /** Absents of the new PDF to take off the start list, "slug:athleteId" (none by default). */
  removed: string[];
  /** A line without a known country, "event:line" → a country code, or "skip" to leave it out. */
  countries: Record<string, string>;
  /** The marks of the PDF for the athletes already known (`markUpdates`), answered all at once. */
  marks?: "take" | "keep";
};

/** The PB and SB on file (outdoor) of a known athlete in a discipline of the program. */
export type CatalogueMarks = {
  athleteId: string;
  discipline: string;
  pr: string | null;
  sb: string | null;
};

/** A mark of the PDF to write on the file of a known athlete, once the admin said yes. */
export type MarkUpdate = {
  index: number;
  athleteId: string;
  name: string;
  kind: "pr" | "sb";
  from: string | null;
  to: string;
};

export const nameChoiceKey = (event: number, line: number) => `${event}:${line}`;
export const absentKey = (slug: string, athleteId: string) => `${slug}:${athleteId}`;

/** The known athletes a line may name. */
const choicesOf = (line: ImportLine) =>
  line.status === "ambiguous" ? line.choices : line.status === "matched" ? [line.athlete] : [];

/** The athlete a line names once the admin answered, "new" to create, null while not answered. */
function lineAthlete(line: ImportLine, chosen: string | undefined): string | null {
  if (line.status === "new" || chosen === "new") return "new";
  const choices = choicesOf(line);
  if (chosen !== undefined) return choices.some((c) => c.athleteId === chosen) ? chosen : null;
  return isNearName(line) ? null : (choices[0]?.athleteId ?? null);
}

/**
 * A relay team or an athlete to create whose country is unknown (#3082: « DER », « ALI » may be a
 * piece of a name). A line linked to the catalogue needs none.
 */
export function needsCountry(
  event: MatchedFinal,
  line: ImportLine,
  chosenName: string | undefined,
): boolean {
  if (lineAthlete(line, chosenName) !== "new") return false;
  const code = line.row.countryCode ?? "";
  return event.final.relay ? !code : !isNationCode(code);
}

/** A country answer counts when it leaves the line out or names a country of the list. */
const countrySettled = (event: MatchedFinal, answer: string | undefined) =>
  answer === COUNTRY_SKIP ||
  (answer !== undefined &&
    (event.final.relay ? relayTeamName(answer) !== null : isNationCode(answer)));

/** What one line of a final becomes in the program. */
export type EntryRead =
  | { status: "known"; athleteId: string }
  /** To create, with its settled country; `key` is the same for the same athlete of another final. */
  | { status: "new"; key: string; countryCode: string }
  /** The same athlete or team as a line above: entered once. */
  | { status: "repeated" }
  /** A team or an athlete without a known country the admin left out. */
  | { status: "skipped" }
  /** Waits for the admin's answer (near name, unknown country). */
  | { status: "open" };

/** The same for two lines that name one athlete to create: the words in their order, as the database. */
const newKey = (name: string, countryCode: string, gender: EventGender) =>
  `new:${catalogueKey(name)}|${countryCode}|${gender}`;

/** Each line of a final, as the preview shows it and as the import writes it. */
export function readEntries(
  event: MatchedFinal,
  index: number,
  choices: Pick<ProgramChoices, "names" | "countries">,
): EntryRead[] {
  const seen = new Set<string>();
  return event.athletes.map((line, j): EntryRead => {
    const choiceKey = nameChoiceKey(index, j);
    const id = lineAthlete(line, choices.names[choiceKey]);
    if (id === null) return { status: "open" };
    let countryCode = line.row.countryCode ?? "";
    if (needsCountry(event, line, choices.names[choiceKey])) {
      const answer = choices.countries[choiceKey];
      if (answer === COUNTRY_SKIP) return { status: "skipped" };
      if (answer === undefined || !countrySettled(event, answer)) return { status: "open" };
      countryCode = answer;
    }
    const key = id === "new" ? newKey(line.row.name, countryCode, event.final.gender) : `id:${id}`;
    if (seen.has(key)) return { status: "repeated" };
    seen.add(key);
    return id === "new" ? { status: "new", key, countryCode } : { status: "known", athleteId: id };
  });
}

/** How many entries these lines make: a line left out or repeated makes none. */
export const enteredCount = (reads: EntryRead[]): number =>
  reads.filter((r) => r.status !== "skipped" && r.status !== "repeated").length;

/** The final of the competition an event of the PDF updates, if any. */
function existingFinalOf(event: MatchedFinal, existing: ExistingFinal[]): ExistingFinal | null {
  if (!event.discipline) return null;
  const key = disciplineKey(event.discipline.name);
  return (
    existing.find((f) => f.gender === event.final.gender && disciplineKey(f.discipline) === key) ??
    null
  );
}

/** What a new version of the PDF changes on a final already created. */
export type ProgramUpdate = {
  index: number;
  final: ExistingFinal;
  /** Lines of the PDF not on the start list yet (new athletes included). */
  newcomers: number;
  /** On the start list, absent from the PDF: kept unless the admin removes them. */
  absents: ExistingFinal["entrants"];
  /** The start in the new PDF, when it differs from the one saved. */
  newStart: string | null;
};

/** The finals of the PDF already in the competition, and what the new version changes on them. */
export function programUpdates(
  events: MatchedFinal[],
  schedule: ScheduledEvent[],
  existing: ExistingFinal[],
  choices: Pick<ProgramChoices, "ignored" | "names" | "countries">,
): ProgramUpdate[] {
  return events.flatMap((event, index) => {
    if (choices.ignored.includes(index)) return [];
    const final = existingFinalOf(event, existing);
    if (!final) return [];
    const reads = readEntries(event, index, choices);
    const ids = new Set(reads.flatMap((r) => (r.status === "known" ? [r.athleteId] : [])));
    const entered = new Set(final.entrants.map((a) => a.athleteId));
    const startsAt = schedule[index]?.startsAt ?? null;
    return [
      {
        index,
        final,
        newcomers: reads.filter(
          (r) => r.status === "new" || (r.status === "known" && !entered.has(r.athleteId)),
        ).length,
        absents: final.entrants.filter((a) => !ids.has(a.athleteId)),
        newStart: startsAt && startsAt !== final.startsAt ? startsAt : null,
      },
    ];
  });
}

/**
 * The finals of the PDF that are the same event (same discipline and sex: a race B, an event printed
 * twice), as groups of indexes: the competition holds one final of each, so the admin keeps one.
 */
export function repeatedFinals(events: MatchedFinal[]): number[][] {
  const groups = new Map<string, number[]>();
  events.forEach((event, index) => {
    if (!event.discipline || !event.final.time) return;
    const key = `${event.final.gender}|${disciplineKey(event.discipline.name)}`;
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}

/**
 * The marks of the PDF the files of known athletes miss (#2921): an SB better than theirs or that
 * they do not have, a PB they do not have. A PB on file changes only when the new SB beats it.
 * Nothing for an event left out or locked.
 */
export function markUpdates(
  events: MatchedFinal[],
  existing: ExistingFinal[],
  choices: Pick<ProgramChoices, "ignored" | "names">,
  catalogue: CatalogueMarks[],
): MarkUpdate[] {
  return events.flatMap((event, index) => {
    const rules = event.discipline?.marks;
    if (!rules || choices.ignored.includes(index)) return [];
    if (existingFinalOf(event, existing)?.locked) return [];
    const beats = (mark: string, other: string) => {
      const [a, b] = [parseMark(mark, rules.unit), parseMark(other, rules.unit)];
      return a !== null && b !== null && isBetter(a, b, rules);
    };
    const seen = new Set<string>();
    return event.athletes.flatMap((line, j): MarkUpdate[] => {
      const athleteId = lineAthlete(line, choices.names[nameChoiceKey(index, j)]);
      if (!athleteId || athleteId === "new" || seen.has(athleteId)) return [];
      seen.add(athleteId);
      const file = catalogue.find(
        (m) => m.athleteId === athleteId && m.discipline === event.discipline!.name,
      );
      const [pr, sb] = [file?.pr ?? null, file?.sb ?? null];
      const { personalBest, seasonBest } = line.row;
      const newSb = seasonBest && (!sb || beats(seasonBest, sb)) ? seasonBest : null;
      const newPr = pr
        ? newSb && beats(newSb, pr)
          ? (personalBest ?? newSb)
          : null
        : personalBest && !(sb && beats(sb, personalBest))
          ? personalBest
          : null;
      const name = choicesOf(line).find((k) => k.athleteId === athleteId)?.name ?? line.row.name;
      return [
        ...(newPr ? [{ index, athleteId, name, kind: "pr" as const, from: pr, to: newPr }] : []),
        ...(newSb ? [{ index, athleteId, name, kind: "sb" as const, from: sb, to: newSb }] : []),
      ];
    });
  });
}

/**
 * The finals of the PDF the competition does not have (one the admin deleted comes back this way),
 * as indexes. One printed twice counts once the admin chose which to keep.
 */
export function newFinals(
  events: MatchedFinal[],
  existing: ExistingFinal[],
  choices: Pick<ProgramChoices, "ignored">,
): number[] {
  const left = (index: number) => !choices.ignored.includes(index);
  const unsettled = repeatedFinals(events)
    .map((group) => group.filter(left))
    .filter((group) => group.length > 1)
    .flat();
  return events.flatMap((event, index) =>
    left(index) &&
    event.discipline &&
    event.final.time &&
    !unsettled.includes(index) &&
    !existingFinalOf(event, existing)
      ? [index]
      : [],
  );
}

/** One point the admin settles before anything is created. */
export type OpenPoint =
  | { kind: "zone" }
  | { kind: "discipline"; index: number }
  | { kind: "time"; index: number }
  /** Several finals are the same event: one is kept, the others left out. */
  | { kind: "repeated"; indexes: number[] }
  | { kind: "name"; index: number; line: number }
  /** A relay team or an athlete whose country is unknown: never created in silence. */
  | { kind: "country"; index: number; line: number }
  | { kind: "moved"; index: number; slug: string }
  /** Marks of the PDF for athletes already known: nothing on their file changes in silence. */
  | { kind: "marks" };

/**
 * The points still open (the days are asked on screen only). An event of a locked final changes
 * nothing, so it raises no point.
 */
export function openPoints(
  events: MatchedFinal[],
  schedule: ScheduledEvent[],
  existing: ExistingFinal[],
  choices: ProgramChoices,
  catalogue: CatalogueMarks[] = [],
): OpenPoint[] {
  const points: OpenPoint[] = choices.zone ? [] : [{ kind: "zone" }];
  const updates = new Map(
    programUpdates(events, schedule, existing, choices).map((u) => [u.index, u]),
  );
  for (const group of repeatedFinals(events)) {
    const indexes = group.filter((index) => !choices.ignored.includes(index));
    if (indexes.length > 1 && !updates.get(indexes[0]!)?.final.locked) {
      points.push({ kind: "repeated", indexes });
    }
  }
  events.forEach((event, index) => {
    if (choices.ignored.includes(index)) return;
    if (!event.discipline) return void points.push({ kind: "discipline", index });
    if (!event.final.time) return void points.push({ kind: "time", index });
    const update = updates.get(index);
    if (update?.final.locked) return;
    event.athletes.forEach((line, j) => {
      const key = nameChoiceKey(index, j);
      if (lineAthlete(line, choices.names[key]) === null) {
        points.push({ kind: "name", index, line: j });
      } else if (
        needsCountry(event, line, choices.names[key]) &&
        !countrySettled(event, choices.countries[key])
      ) {
        points.push({ kind: "country", index, line: j });
      }
    });
    if (update?.newStart && !choices.times[update.final.slug]) {
      points.push({ kind: "moved", index, slug: update.final.slug });
    }
  });
  if (!choices.marks && markUpdates(events, existing, choices, catalogue).length > 0) {
    points.push({ kind: "marks" });
  }
  return points;
}

/** A PB or SB written on the file of an entrant, in the discipline of the final. */
export type PlannedMark = { kind: "pr" | "sb"; mark: string };
export type PlannedEntry = (
  | {
      athleteId: string;
      /** The name of the PDF the admin linked to this athlete: recognised at the next import (#2924). */
      variant?: string;
    }
  | { new: number }
) & { marks?: PlannedMark[] };

/** One final to create, or to update when `slug` names one already created. */
export type PlannedEvent = {
  /** The final to update; null for a new one (`newSlug` is its wanted address). */
  slug: string | null;
  newSlug: string;
  discipline: string;
  gender: EventGender;
  startsAt: string;
  lockAt: string;
  /** A final already created takes the new time (`startsAt`, `lockAt`); kept otherwise. */
  move: boolean;
  entries: PlannedEntry[];
  /** Absents taken off the start list of a final already created (nobody predicted them). */
  remove: string[];
};

/** An athlete created with the program; a relay line is a team. */
export type NewAthlete = {
  index: number;
  name: string;
  countryCode: string;
  gender: EventGender;
  slug: string;
  team: boolean;
};

export type ProgramPlan = { events: PlannedEvent[]; athletes: NewAthlete[] };

/** Most new athletes one import creates: the limit of admin_create_athletes for a program (#3081). */
export const MAX_PROGRAM_ATHLETES = 1000;
/** Most finals of one import, and most entrants of one final: the limits of admin_import_program. */
export const MAX_PROGRAM_FINALS = 100;
export const MAX_FINAL_ENTRANTS = 200;

/** A limit of the database the program goes past, with what the import would send. */
export type ProgramLimit =
  | { kind: "finals"; count: number }
  | { kind: "entrants"; index: number; count: number }
  | { kind: "athletes"; count: number };

const LIMIT_ERRORS = {
  finals: "PROGRAM_TOO_MANY_FINALS",
  entrants: "PROGRAM_TOO_MANY_ENTRANTS",
  athletes: "PROGRAM_TOO_MANY_ATHLETES",
} as const;

/** An athlete to create, with the first final and line that name it, and the keys of all of them. */
type CreatedAthlete = { keys: string[]; event: number; line: number; athlete: NewAthlete };

/**
 * The athletes and teams the finals at `indexes` create, each once, with the first line that
 * names it. The preview counts them, the import writes them: the same number. An athlete of a mixed
 * final is the one of that name in a men's or a women's final (#3343), unless both have one.
 */
export function athletesToCreate(
  events: MatchedFinal[],
  indexes: number[],
  choices: Pick<ProgramChoices, "names" | "countries">,
): CreatedAthlete[] {
  const lines = indexes.flatMap((index) => {
    const { athletes, final } = events[index]!;
    return readEntries(events[index]!, index, choices).flatMap((read, line) =>
      read.status === "new"
        ? [{ ...read, event: index, line, final, row: athletes[line]!.row }]
        : [],
    );
  });
  const read = new Set(lines.map((l) => l.key));
  const created = new Map<string, CreatedAthlete>();
  for (const { key, countryCode, event, line, final, row } of lines) {
    const sexes =
      final.gender === "X" && !final.relay
        ? (["F", "M"] as const).filter((sex) => read.has(newKey(row.name, countryCode, sex)))
        : [];
    const gender = sexes.length === 1 ? sexes[0]! : final.gender;
    const person = newKey(row.name, countryCode, gender);
    const known = created.get(person);
    if (known) {
      known.keys.push(key);
      continue;
    }
    const athlete = {
      index: created.size,
      name: row.name,
      countryCode,
      gender,
      slug: athleteSlug(row.name),
      team: final.relay,
    };
    created.set(person, { keys: [key], event, line, athlete });
  }
  return [...created.values()];
}

/** The finals the import writes, as indexes: neither left out, nor unknown, nor locked. */
function writtenFinals(
  events: MatchedFinal[],
  existing: ExistingFinal[],
  choices: Pick<ProgramChoices, "ignored">,
): number[] {
  return events.flatMap((event, index) =>
    event.discipline &&
    event.final.time &&
    !choices.ignored.includes(index) &&
    !existingFinalOf(event, existing)?.locked
      ? [index]
      : [],
  );
}

/**
 * The limits of the database the program goes past: the preview says each one before the admin
 * confirms, and the import refuses with the first one (#3346).
 */
export function programLimits(
  events: MatchedFinal[],
  existing: ExistingFinal[],
  choices: Pick<ProgramChoices, "ignored" | "names" | "countries">,
): ProgramLimit[] {
  const written = writtenFinals(events, existing, choices);
  const athletes = athletesToCreate(events, written, choices).length;
  return [
    ...(written.length > MAX_PROGRAM_FINALS
      ? [{ kind: "finals" as const, count: written.length }]
      : []),
    ...written.flatMap((index) => {
      const count = enteredCount(readEntries(events[index]!, index, choices));
      return count > MAX_FINAL_ENTRANTS ? [{ kind: "entrants" as const, index, count }] : [];
    }),
    ...(athletes > MAX_PROGRAM_ATHLETES ? [{ kind: "athletes" as const, count: athletes }] : []),
  ];
}

/**
 * What the import writes, built from the preview and the admin's answers; refused while a point
 * is open. A locked final is left as it is; an athlete in several finals is created once.
 */
export function programPlan(
  competition: string,
  events: MatchedFinal[],
  schedule: ScheduledEvent[],
  existing: ExistingFinal[],
  choices: ProgramChoices,
  catalogue: CatalogueMarks[] = [],
): ProgramPlan | { error: "PROGRAM_NOT_SETTLED" | (typeof LIMIT_ERRORS)[ProgramLimit["kind"]] } {
  if (openPoints(events, schedule, existing, choices, catalogue).length > 0) {
    return { error: "PROGRAM_NOT_SETTLED" };
  }
  const [limit] = programLimits(events, existing, choices);
  if (limit) return { error: LIMIT_ERRORS[limit.kind] };
  const taken = choices.marks === "take" ? markUpdates(events, existing, choices, catalogue) : [];
  const updates = new Map(
    programUpdates(events, schedule, existing, choices).map((u) => [u.index, u]),
  );
  const planned = writtenFinals(events, existing, choices).flatMap((index) => {
    const event = events[index]!;
    const { startsAt, locksAt } = schedule[index] ?? {};
    if (!event.discipline || !startsAt || !locksAt) return [];
    const update = updates.get(index);
    return [{ index, event, discipline: event.discipline.name, startsAt, locksAt, update }];
  });
  const created = athletesToCreate(
    events,
    planned.map((p) => p.index),
    choices,
  );
  const indexOf = new Map(created.flatMap((c) => c.keys.map((k) => [k, c.athlete.index])));
  return {
    athletes: created.map((c) => c.athlete),
    events: planned.map(({ index, event, discipline, startsAt, locksAt, update }) => ({
      slug: update?.final.slug ?? null,
      newSlug: eventSlug(competition, event.final.gender, discipline, "final"),
      discipline,
      gender: event.final.gender,
      startsAt,
      lockAt: locksAt,
      move: update ? choices.times[update.final.slug] === "take" : false,
      entries: readEntries(event, index, choices).flatMap((read, j): PlannedEntry[] => {
        if (read.status === "known") {
          const marks = taken
            .filter((m) => m.index === index && m.athleteId === read.athleteId)
            .map(({ kind, to }): PlannedMark => ({ kind, mark: to }));
          const line = event.athletes[j]!;
          const athlete = choicesOf(line).find((c) => c.athleteId === read.athleteId);
          const variant = athlete && newSpelling(line.row.name, athlete);
          return [
            {
              athleteId: read.athleteId,
              ...(variant && { variant }),
              ...(marks.length > 0 && { marks }),
            },
          ];
        }
        if (read.status !== "new") return [];
        const { personalBest, seasonBest } = event.athletes[j]!.row;
        const marks: PlannedMark[] = [
          ...(personalBest ? [{ kind: "pr" as const, mark: personalBest }] : []),
          ...(seasonBest ? [{ kind: "sb" as const, mark: seasonBest }] : []),
        ];
        return [{ new: indexOf.get(read.key)!, ...(marks.length > 0 && { marks }) }];
      }),
      remove: (update?.absents ?? [])
        .filter(
          (a) =>
            a.podiums === 0 && choices.removed.includes(absentKey(update!.final.slug, a.athleteId)),
        )
        .map((a) => a.athleteId),
    })),
  };
}

/** Why the database refused: it exists already, or the plan creates the same athlete twice. */
export type ProgramDuplicate =
  | { kind: "final"; discipline: string; gender: EventGender }
  | { kind: "athlete"; name: string; countryCode: string }
  | { kind: "team"; name: string; countryCode: string; gender: EventGender }
  /** Under two countries or two spellings in the PDF: in the catalogue, maybe not at all. */
  | { kind: "twice"; name: string }
  /** A man and a woman to create, and a mixed final that names one of them. */
  | { kind: "mixed"; name: string };

/**
 * The line of a refused plan that exists already, read against the finals and the athletes as they
 * are now (someone else created it meanwhile), or repeated in the plan. Same order as the database:
 * the athletes first. Null when nothing explains the refusal.
 */
export function planDuplicate(
  plan: ProgramPlan,
  existing: Pick<ExistingFinal, "discipline" | "gender">[],
  athletes: ComparedAthlete[],
): ProgramDuplicate | null {
  for (const [i, athlete] of plan.athletes.entries()) {
    const { name, countryCode, gender } = athlete;
    const known = athletes.find((k) => isSameAthlete(athlete, k));
    if (known) {
      return athlete.team && known.team
        ? { kind: "team", name, countryCode, gender }
        : { kind: "athlete", name, countryCode };
    }
    const twin = plan.athletes.slice(0, i).find((k) => isSameAthlete(athlete, k));
    if (twin) {
      const mixed = twin.gender !== gender && twin.countryCode === countryCode;
      return { kind: mixed && !athlete.team && !twin.team ? "mixed" : "twice", name };
    }
  }
  const key = (f: Pick<ExistingFinal, "discipline" | "gender">) =>
    `${f.gender}|${disciplineKey(f.discipline)}`;
  const finals = new Set(existing.map(key));
  for (const event of plan.events) {
    if (event.slug !== null) continue;
    if (finals.has(key(event))) {
      return { kind: "final", discipline: event.discipline, gender: event.gender };
    }
    finals.add(key(event));
  }
  return null;
}
