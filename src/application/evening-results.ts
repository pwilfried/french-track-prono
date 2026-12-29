import { eventPhase } from "@/domain/countdown";
import {
  blockingProblems,
  matchEvening,
  splitEveningDocument,
  type EveningChoices,
  type EveningConfirmations,
  type EveningEvent,
  type EveningItem,
  type EveningSkipped,
} from "@/domain/evening-results";
import type { EventSummary } from "@/domain/event";
import {
  podiumFromPerformances,
  tidyPerformances,
  type Performance,
  type PodiumLine,
} from "@/domain/performance";
import { recordGaps, type RecordGap } from "@/domain/record-gap";
import {
  MAX_FILE_BYTES,
  MAX_PASTE_CHARS,
  MAX_PASTE_LINES,
  MAX_PDF_PAGES,
} from "@/domain/race-history";

import { UseCaseError } from "./errors";
import type { EventReader } from "./list-events";
import type { PerformanceRepository } from "./enter-performances";
import type { DocumentReader } from "./race-history";
import { saveResultSheet } from "./save-result-sheet";

/** What the admin drops or pastes: a file is read in memory, never kept (#2300). */
export type EveningSource = { kind: "text"; text: string } | { kind: "pdf"; bytes: Uint8Array };

/** The text of the document, bounded; the one place the size limits are checked. */
export async function readEveningText(
  source: EveningSource,
  documents: DocumentReader,
): Promise<string> {
  let text: string;
  if (source.kind === "text") {
    text = source.text;
  } else {
    if (source.bytes.length === 0) throw new UseCaseError("EVENING_EMPTY");
    if (source.bytes.length > MAX_FILE_BYTES) throw new UseCaseError("EVENING_FILE_TOO_BIG");
    const read = await documents.pdfLines(source.bytes, MAX_PDF_PAGES);
    if (read === "too_long") throw new UseCaseError("EVENING_FILE_TOO_BIG");
    if (read === "unreadable") throw new UseCaseError("EVENING_FILE_UNREADABLE");
    text = read.map((cells) => cells.join(" ")).join("\n");
    if (text.replace(/\s/g, "").length < 20) throw new UseCaseError("EVENING_FILE_UNREADABLE");
  }
  if (text.length > MAX_PASTE_CHARS || text.split("\n").length > MAX_PASTE_LINES) {
    throw new UseCaseError("EVENING_TOO_LONG");
  }
  if (!text.trim()) throw new UseCaseError("EVENING_EMPTY");
  return text;
}

type Ports = {
  events: EventReader;
  performances: PerformanceRepository;
  documents: DocumentReader;
  now?: () => Date;
};

/** The finals of a competition with their start lists, as the document is matched against them. */
async function eveningEvents(
  ports: Pick<Ports, "events">,
  competitionSlug: string,
): Promise<{ events: EveningEvent[]; summaries: Map<string, EventSummary> }> {
  const summaries = (await ports.events.listByCompetition(competitionSlug)).filter(
    (e) => e.round === "final",
  );
  const events: EveningEvent[] = [];
  for (const summary of summaries) {
    const detail = await ports.events.findBySlug(competitionSlug, summary.slug);
    if (!detail) continue;
    events.push({
      id: detail.id,
      slug: detail.slug,
      discipline: detail.discipline,
      gender: detail.gender,
      unit: detail.markUnit ?? "time",
      ...(detail.markRange ? { range: detail.markRange } : {}),
      entries: detail.entries.map((e) => ({
        athleteId: e.athleteId,
        name: e.name,
        countryCode: e.countryCode,
      })),
    });
  }
  return { events, summaries: new Map(summaries.map((s) => [s.id, s])) };
}

export type EveningPreview = {
  /** The text read, so that the admin sends one event at a time without dropping the file again. */
  text: string;
  items: (EveningItem & {
    /** Pronos still open: the event is not sent, saving would lock it (#1063). */
    open: boolean;
    /** A result already stored for the event, and whether the document gives the same. */
    stored: "none" | "same" | "different";
    previous: Performance[];
    /** The podium already stored, shown before the corrected one. */
    previousPodium: PodiumLine[];
    /** The « PB » and « SB » of the document the known records contradict (#2396): a warning. */
    recordGaps: RecordGap[];
  })[];
  skipped: EveningSkipped[];
  /** The Manager seasons already over whose champion these results may change (#3012): a warning. */
  finishedSeasons: number;
};

const sameSheet = (a: Performance[], b: Performance[]) => {
  const key = (l: Performance) =>
    `${l.athleteId}|${l.status}|${l.place ?? ""}|${l.mark ?? ""}|${[...l.records].sort().join(",")}`;
  const left = a.map(key).sort();
  const right = b.map(key).sort();
  return left.length === right.length && left.every((k, i) => k === right[i]);
};

/** Reads the document of a whole evening and matches it with the competition; nothing is written. */
export function previewEvening(ports: Ports) {
  const now = ports.now ?? (() => new Date());
  return {
    async execute(input: {
      competitionSlug: string;
      source: EveningSource | { kind: "read"; text: string };
      choices?: EveningChoices;
    }): Promise<EveningPreview> {
      const text =
        input.source.kind === "read"
          ? await readEveningText({ kind: "text", text: input.source.text }, ports.documents)
          : await readEveningText(input.source, ports.documents);
      const { finals, skipped } = splitEveningDocument(text);
      if (finals.length === 0 && skipped.length === 0) throw new UseCaseError("EVENING_EMPTY");
      const { events, summaries } = await eveningEvents(ports, input.competitionSlug);
      const items = [];
      for (const item of matchEvening(finals, events, input.choices)) {
        const summary = item.event ? summaries.get(item.event.id) : undefined;
        const previous = item.event ? await ports.performances.find(item.event.id) : [];
        const known = item.event ? await ports.performances.knownRecords(item.event.id) : null;
        items.push({
          ...item,
          open: summary ? eventPhase(now(), summary.lockAt) === "open" : false,
          previous,
          previousPodium: podiumFromPerformances(
            tidyPerformances(previous, item.event?.unit ?? "time"),
          ),
          recordGaps:
            item.event && known
              ? recordGaps(item.lines, known.records, item.event.unit, known.day)
              : [],
          stored:
            previous.length === 0 ? "none" : sameSheet(previous, item.lines) ? "same" : "different",
        } as const);
      }
      const [event] = events;
      const finishedSeasons = event ? await ports.performances.finishedSeasons(event.id) : 0;
      if (finishedSeasons === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return { text, items, skipped, finishedSeasons };
    },
  };
}

/**
 * Sends the result of one event of the evening. Everything is checked again from the text: the
 * event is matched anew, the pronos must be closed, the sheet must be ready, and a result already
 * stored that differs is replaced only with `correct`; a mark out
 * of range or an incomplete podium passes only once confirmed (#2382). One event at a time, so a failure keeps the others.
 */
export function sendEveningEvent(ports: Ports & Parameters<typeof saveResultSheet>[0]) {
  return {
    async execute(input: {
      competitionSlug: string;
      /** The block of the document, counted from the top: the one sent. */
      block: number;
      text: string;
      choices?: EveningChoices;
      correct: boolean;
      confirmed?: EveningConfirmations;
    }): Promise<void> {
      const preview = await previewEvening(ports).execute({
        competitionSlug: input.competitionSlug,
        source: { kind: "read", text: input.text },
        ...(input.choices ? { choices: input.choices } : {}),
      });
      const item = preview.items[input.block];
      if (!item?.event) throw new UseCaseError("EVENT_NOT_FOUND");
      if (item.open) throw new UseCaseError("EVENING_EVENT_OPEN");
      if (blockingProblems(item.problems, input.confirmed ?? {}).length > 0)
        throw new UseCaseError("EVENING_EVENT_NOT_READY");
      if (item.stored === "same") return;
      if (item.stored === "different" && !input.correct) {
        throw new UseCaseError("EVENING_RESULT_KEPT");
      }
      await saveResultSheet(ports).execute({
        eventId: item.event.id,
        competitionSlug: input.competitionSlug,
        final: true,
        unit: item.event.unit,
        ...(item.event.range ? { range: item.event.range } : {}),
        lines: item.lines,
        confirmOutOfRange: input.confirmed?.outOfRange ?? false,
      });
    },
  };
}
