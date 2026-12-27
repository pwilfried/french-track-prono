import { disciplineKey, wantedName } from "./program-match";
import { readEventTitle, readRoundLine, roundKind } from "./program-pdf";
import {
  outOfRangeMarks,
  performanceProblem,
  podiumFromPerformances,
  tidyPerformances,
  type Performance,
  type PodiumLine,
} from "./performance";
import type { MarkUnit } from "./discipline";
import type { MarkRange } from "./mark-range";
import type { EventGender } from "./event";
import { sheetPodiumState } from "./official-result";
import { matchResults, parseResultsTable, type ResultRow } from "./result-import";
import { levenshtein, MAX_DISTANCE, nameKey } from "./start-list-import";

/** One block of the document: a title and the result lines under it. */
export type EveningBlock = {
  discipline: string;
  gender: EventGender;
  round: string | null;
  rows: ResultRow[];
};

/** A block left out: only finals are played, so a heat, a semi-final or a qualification is not read. */
export type EveningSkipped = {
  discipline: string;
  gender: EventGender;
  round: string;
  reason: "NOT_A_FINAL" | "UNREADABLE_ROUND";
};

export type EveningSplit = { finals: EveningBlock[]; skipped: EveningSkipped[] };

/**
 * Cuts the text of a whole evening into one block per title (#2300). Only finals are kept: a block of
 * heats, semi-finals or qualifications is listed as left out, never attached to the final of the
 * same discipline; a round that cannot be read is flagged, never guessed. Lines before any title
 * belong to no one and are dropped.
 */
export function splitEveningDocument(text: string): EveningSplit {
  type Open = { block: EveningBlock; lines: string[]; kind: "final" | "other" | "unreadable" };
  const opened: Open[] = [];
  let current: Open | null = null;
  let waitingRound = false;
  const open = (title: ReturnType<typeof readEventTitle> & object) => {
    const kind = roundKind(title.round);
    current = {
      block: { discipline: title.discipline, gender: title.gender, round: title.round, rows: [] },
      lines: [],
      kind,
    };
    opened.push(current);
    waitingRound = title.roundPending;
  };
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const title = readEventTitle(line);
    if (title) {
      open(title);
      continue;
    }
    if (!current) continue;
    const cur: Open = current;
    if (waitingRound) {
      waitingRound = false;
      const round = readRoundLine(line);
      if (round) {
        cur.block.round = round;
        cur.kind = roundKind(round);
        continue;
      }
    }
    cur.lines.push(line);
  }
  const finals: EveningBlock[] = [];
  const skipped: EveningSkipped[] = [];
  for (const { block, lines, kind } of opened) {
    if (kind === "final") {
      finals.push({ ...block, rows: parseResultsTable(lines.join("\n")) });
    } else {
      skipped.push({
        discipline: block.discipline,
        gender: block.gender,
        round: block.round ?? "",
        reason: kind === "other" ? "NOT_A_FINAL" : "UNREADABLE_ROUND",
      });
    }
  }
  return { finals, skipped };
}

/** A final of the competition the document can be attached to. */
export type EveningEvent = {
  id: string;
  slug: string;
  discipline: string;
  gender: EventGender;
  unit: MarkUnit;
  range?: MarkRange;
  entries: { athleteId: string; name: string; countryCode: string }[];
};

export type EveningProblem =
  | "EVENT_UNKNOWN"
  | "EVENT_AMBIGUOUS"
  | "ATHLETE_UNKNOWN"
  | "MARK_OUT_OF_RANGE"
  | "RESULT_INVALID"
  | "PODIUM_INCOMPLETE"
  | "NOBODY_RANKED"
  | "NO_RESULT";

/** What the admin checked in the document and sends anyway. */
export type EveningConfirmations = { outOfRange?: boolean; incomplete?: boolean };

/** The problems that still hold an event back once the admin confirmed what can be. */
export function blockingProblems(
  problems: EveningProblem[],
  confirmed: EveningConfirmations,
): EveningProblem[] {
  return problems.filter(
    (p) =>
      !(p === "MARK_OUT_OF_RANGE" && confirmed.outOfRange) &&
      !(p === "PODIUM_INCOMPLETE" && confirmed.incomplete),
  );
}

/** What the admin chose where the app only proposes: nothing is settled without it (#2300). */
export type EveningChoices = {
  /** Block index to the slug of the event the admin picked. */
  event?: Record<number, string>;
  /** Block index, then row index in the block, to the athlete the admin picked. */
  athlete?: Record<number, Record<number, string>>;
};

/** An unmatched row of the podium and the athletes of the start list it may be. */
export type EveningSuggestion = {
  row: number;
  name: string;
  place: number | null;
  mark: string | null;
  options: { athleteId: string; name: string }[];
};

export type EveningItem = {
  block: EveningBlock;
  /** The one event the block belongs to; null when none or several fit: the admin chooses. */
  event: EveningEvent | null;
  candidates: EveningEvent[];
  /** What the admin may pick when the event is not settled: the candidates, else the same sex. */
  proposals: EveningEvent[];
  /** Unmatched rows with the closest names of the start list, closest first. */
  suggestions: EveningSuggestion[];
  lines: Performance[];
  podium: PodiumLine[];
  /** Rows of the block that match no athlete of the event; outside the podium they do not block. */
  unmatched: ResultRow[];
  /** A point to settle blocks this event only, never the others. */
  problems: EveningProblem[];
};

function problemsOf(
  event: EveningEvent,
  lines: Performance[],
  unmatched: ResultRow[],
): { problems: EveningProblem[]; podium: PodiumLine[] } {
  const problems: EveningProblem[] = [];
  if (lines.length === 0) return { problems: ["NO_RESULT"], podium: [] };
  const tidy = tidyPerformances(lines, event.unit);
  const podium = podiumFromPerformances(tidy);
  if (performanceProblem(tidy, event.unit)) return { problems: ["RESULT_INVALID"], podium };
  const unknown = unmatched.filter((r) => r.status === "ok");
  const state = sheetPodiumState(tidy);
  if (unknown.some((r) => r.place !== null && r.place <= 3)) {
    // The podium is judged once the admin has said who it is.
    problems.push("ATHLETE_UNKNOWN");
  } else if (state === "invalid" || (state !== "complete" && unknown.length > 0)) {
    // A finisher the start list does not know, while a place of the podium is empty: a gap.
    problems.push("RESULT_INVALID");
  } else if (state === "nobody") {
    problems.push("NOBODY_RANKED");
  } else if (state === "incomplete") {
    problems.push("PODIUM_INCOMPLETE");
  }
  if (outOfRangeMarks(tidy, event.unit, event.range).length > 0) {
    problems.push("MARK_OUT_OF_RANGE");
  }
  return { problems, podium };
}

function suggestionsOf(
  block: EveningBlock,
  unmatched: ResultRow[],
  event: EveningEvent,
  taken: Set<string>,
): EveningSuggestion[] {
  return unmatched.flatMap((row) => {
    if (row.status !== "ok") return [];
    const key = nameKey(row.name);
    const options = event.entries
      .filter((e) => !taken.has(e.athleteId))
      .map((e) => ({ e, distance: levenshtein(key, nameKey(e.name)) }))
      .filter((c) => c.distance <= MAX_DISTANCE + 2)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 3)
      .map((c) => ({ athleteId: c.e.athleteId, name: c.e.name }));
    return [
      { row: block.rows.indexOf(row), name: row.name, place: row.place, mark: row.mark, options },
    ];
  });
}

/**
 * Attaches each final of the document to an event of the competition by discipline and sex, then
 * its rows to the start list. Nothing is guessed: no event, or two, leaves the block to the admin,
 * who picks among the proposals; a name close to one of the start list is proposed, never taken.
 * Every block is judged alone (#2300).
 */
export function matchEvening(
  finals: EveningBlock[],
  events: EveningEvent[],
  choices: EveningChoices = {},
): EveningItem[] {
  return finals.map((block, n) => {
    const wanted = wantedName({
      discipline: block.discipline,
      gender: block.gender,
      relay: /relay|relais|\b4 ?x ?\d/i.test(block.discipline),
    });
    const candidates =
      wanted === null
        ? []
        : events.filter(
            (e) =>
              e.gender === block.gender && disciplineKey(e.discipline) === disciplineKey(wanted),
          );
    const proposals =
      candidates.length > 0 ? candidates : events.filter((e) => e.gender === block.gender);
    const picked = proposals.find((e) => e.slug === choices.event?.[n]);
    const event = picked ?? (candidates.length === 1 ? candidates[0]! : null);
    if (!event) {
      return {
        block,
        event: null,
        candidates,
        proposals,
        suggestions: [],
        lines: [],
        podium: [],
        unmatched: [],
        problems: [candidates.length > 1 ? "EVENT_AMBIGUOUS" : "EVENT_UNKNOWN"],
      };
    }
    const chosen = new Map<number, string>();
    for (const [row, athleteId] of Object.entries(choices.athlete?.[n] ?? {})) {
      const r = block.rows[Number(row)];
      if (r && event.entries.some((e) => e.athleteId === athleteId))
        chosen.set(Number(row), athleteId);
    }
    const chosenIds = new Set(chosen.values());
    const free = block.rows.filter((_, i) => !chosen.has(i));
    const rest = matchResults(
      free,
      event.entries.filter((e) => !chosenIds.has(e.athleteId)),
    );
    const lines = [
      ...rest.lines,
      ...[...chosen].map(([row, athleteId]) => {
        const r = block.rows[row]!;
        return { athleteId, status: r.status, place: r.place, mark: r.mark, records: r.records };
      }),
    ];
    const taken = new Set(lines.map((l) => l.athleteId));
    const { problems, podium } = problemsOf(event, lines, rest.unmatched);
    return {
      block,
      event,
      candidates,
      proposals,
      suggestions: suggestionsOf(block, rest.unmatched, event, taken),
      lines,
      podium,
      unmatched: rest.unmatched,
      problems,
    };
  });
}
