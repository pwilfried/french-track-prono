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
import type { MarkUnit, DisciplineFamily } from "./discipline";
import type { EventGender } from "./event";
import { isValidOfficialPodium } from "./official-result";
import { matchResults, parseResultsTable, type ResultRow } from "./result-import";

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
  family?: DisciplineFamily;
  entries: { athleteId: string; name: string; countryCode: string }[];
};

export type EveningProblem =
  | "EVENT_UNKNOWN"
  | "EVENT_AMBIGUOUS"
  | "ATHLETE_UNKNOWN"
  | "MARK_OUT_OF_RANGE"
  | "RESULT_INVALID"
  | "NO_RESULT";

export type EveningItem = {
  block: EveningBlock;
  /** The one event the block belongs to; null when none or several fit: the admin chooses. */
  event: EveningEvent | null;
  candidates: EveningEvent[];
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
  if (unmatched.some((r) => r.status === "ok" && r.place !== null && r.place <= 3)) {
    problems.push("ATHLETE_UNKNOWN");
  }
  if (performanceProblem(tidy, event.unit) || !isValidOfficialPodium(podium)) {
    problems.push("RESULT_INVALID");
  } else if (outOfRangeMarks(tidy, event.unit, event.family).length > 0) {
    problems.push("MARK_OUT_OF_RANGE");
  }
  return { problems, podium };
}

/**
 * Attaches each final of the document to an event of the competition by discipline and sex, then
 * its rows to the start list. Nothing is guessed: no event, or two, leaves the block to the admin.
 * Every block is judged alone (#2300).
 */
export function matchEvening(finals: EveningBlock[], events: EveningEvent[]): EveningItem[] {
  return finals.map((block) => {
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
    const event = candidates.length === 1 ? candidates[0]! : null;
    if (!event) {
      return {
        block,
        event: null,
        candidates,
        lines: [],
        podium: [],
        unmatched: [],
        problems: [candidates.length > 1 ? "EVENT_AMBIGUOUS" : "EVENT_UNKNOWN"],
      };
    }
    const { lines, unmatched } = matchResults(block.rows, event.entries);
    const { problems, podium } = problemsOf(event, lines, unmatched);
    return { block, event, candidates, lines, podium, unmatched, problems };
  });
}
