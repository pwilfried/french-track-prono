"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  previewEvening,
  sendEveningEvent,
  type EveningPreview,
} from "@/application/evening-results";
import type { NamedRecordGap } from "@/components/admin/record-gaps";
import type { EveningChoices, EveningProblem } from "@/domain/evening-results";
import { emptyPodiumRanks } from "@/domain/official-result";
import { MAX_PASTE_CHARS } from "@/domain/race-history";
import {
  createPdfDocumentReader,
  createSupabaseEventReader,
  createSupabasePerformanceRepository,
} from "@/infra";

import { formText } from "../../../../form-data";
import { publicDataChanged } from "../../../../public-data";
import { adminOnly } from "../../../guard";
import { sheetPorts } from "../../../[slug]/sheet-ports";

type PodiumView = { name: string; rank: number; mark: string | null }[];

/** What the page needs of the reading: no athlete id of a result or file, only what is shown. */
export type EveningView = {
  text: string;
  skipped: number;
  /** The Manager seasons already over whose champion these results may change (#3012). */
  finishedSeasons: number;
  items: {
    block: number;
    slug: string | null;
    title: string;
    problems: EveningProblem[];
    open: boolean;
    stored: "none" | "same" | "different";
    unmatched: number;
    podium: PodiumView;
    /** The places nobody took, one or two athletes only being ranked (#2382). */
    emptyRanks: number[];
    previousPodium: PodiumView;
    /** The « PB » and « SB » the known records contradict (#2396). */
    recordGaps: NamedRecordGap[];
    /** Every line of the sheet, for the full view of the event. */
    sheet: { name: string; place: number | null; status: string; mark: string | null }[];
    /** Events the admin may pick when the title does not settle it. */
    proposals: { slug: string; title: string }[];
    /** Names close to one of the start list: the admin picks, nothing is taken. */
    suggestions: {
      row: number;
      name: string;
      options: { athleteId: string; name: string }[];
    }[];
  }[];
};

type Outcome<T> = T | { error: ErrorCode };

async function run<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return { error: error.code };
  }
}

const viewOf = (preview: EveningPreview): EveningView => ({
  text: preview.text,
  skipped: preview.skipped.length,
  finishedSeasons: preview.finishedSeasons,
  items: preview.items.map((i, block) => {
    const nameOf = (athleteId: string) =>
      i.event?.entries.find((e) => e.athleteId === athleteId)?.name ?? "";
    const podiumView = (podium: typeof i.podium): PodiumView =>
      podium.map((p) => ({ name: nameOf(p.athleteId), rank: p.rank, mark: p.mark }));
    return {
      block,
      slug: i.event?.slug ?? null,
      title: `${i.block.discipline} ${i.block.gender}`,
      problems: i.problems,
      open: i.open,
      stored: i.stored,
      unmatched: i.unmatched.length,
      podium: podiumView(i.podium),
      emptyRanks: i.problems.includes("PODIUM_INCOMPLETE") ? emptyPodiumRanks(i.podium) : [],
      previousPodium: podiumView(i.previousPodium),
      recordGaps: i.recordGaps.map((g) => ({ ...g, name: nameOf(g.athleteId) })),
      sheet: i.lines.map((l) => ({
        name: nameOf(l.athleteId),
        place: l.place,
        status: l.status,
        mark: l.mark,
      })),
      proposals: i.proposals.map((e) => ({ slug: e.slug, title: `${e.discipline} ${e.gender}` })),
      suggestions: i.suggestions.map((x) => ({
        row: x.row,
        name: x.name,
        options: x.options,
      })),
    };
  }),
});

/** The picks of the admin, read from a bounded JSON field; anything odd is ignored. */
function choicesOf(data: FormData): EveningChoices {
  try {
    const raw = formText(data, "choices");
    if (raw.length > 20_000) return {};
    const parsed: unknown = JSON.parse(raw || "{}");
    if (typeof parsed !== "object" || parsed === null) return {};
    const { event, athlete } = parsed as { event?: unknown; athlete?: unknown };
    const out: EveningChoices = {};
    if (event && typeof event === "object") {
      out.event = Object.fromEntries(
        Object.entries(event).filter(
          ([k, v]) => /^\d{1,3}$/.test(k) && typeof v === "string" && v.length < 200,
        ),
      ) as Record<number, string>;
    }
    if (athlete && typeof athlete === "object") {
      out.athlete = {};
      for (const [k, rows] of Object.entries(athlete)) {
        if (!/^\d{1,3}$/.test(k) || !rows || typeof rows !== "object") continue;
        out.athlete[Number(k)] = Object.fromEntries(
          Object.entries(rows).filter(
            ([r, v]) => /^\d{1,4}$/.test(r) && typeof v === "string" && v.length < 100,
          ),
        ) as Record<number, string>;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Reads the dropped PDF or the pasted text; nothing is written, the file is never kept. */
export async function readEveningAction(data: FormData): Promise<Outcome<EveningView>> {
  const { client } = await adminOnly();
  return run(async () => {
    const file = data.get("file");
    const source =
      file instanceof File && file.size > 0
        ? ({ kind: "pdf", bytes: new Uint8Array(await file.arrayBuffer()) } as const)
        : ({ kind: "text", text: formText(data, "text").slice(0, MAX_PASTE_CHARS + 1) } as const);
    if (source.kind === "pdf" && file instanceof File && file.size > 5 * 1024 * 1024) {
      throw new UseCaseError("EVENING_FILE_TOO_BIG");
    }
    const preview = await previewEvening({
      events: createSupabaseEventReader(client),
      performances: createSupabasePerformanceRepository(client),
      documents: createPdfDocumentReader(),
    }).execute({
      competitionSlug: formText(data, "competition"),
      source,
      choices: choicesOf(data),
    });
    return viewOf(preview);
  });
}

/** Sends one event of the evening, everything checked again on the server. */
export async function sendEveningEventAction(data: FormData): Promise<Outcome<{ sent: true }>> {
  const { client } = await adminOnly();
  const outcome = await run(async () => {
    await sendEveningEvent({
      ...sheetPorts(client),
      events: createSupabaseEventReader(client),
      documents: createPdfDocumentReader(),
    }).execute({
      competitionSlug: formText(data, "competition"),
      block: Number(formText(data, "block")),
      choices: choicesOf(data),
      text: formText(data, "text").slice(0, MAX_PASTE_CHARS + 1),
      correct: data.get("correct") === "on",
      confirmed: {
        outOfRange: data.get("confirmOutOfRange") === "on",
        incomplete: data.get("confirmIncomplete") === "on",
      },
    });
    return { sent: true } as const;
  });
  if ("sent" in outcome) {
    publicDataChanged("result");
    revalidatePath("/admin");
  }
  return outcome;
}
