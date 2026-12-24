"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  previewEvening,
  sendEveningEvent,
  type EveningPreview,
} from "@/application/evening-results";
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

/** What the page needs of the reading: no athlete id or file, only what is shown. */
export type EveningView = {
  text: string;
  skipped: number;
  items: {
    slug: string | null;
    title: string;
    candidates: number;
    problems: string[];
    open: boolean;
    stored: "none" | "same" | "different";
    unmatched: number;
    podium: { name: string; rank: number; mark: string | null }[];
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
  items: preview.items.map((i) => ({
    slug: i.event?.slug ?? null,
    title: `${i.block.discipline} ${i.block.gender}`,
    candidates: i.candidates.length,
    problems: i.problems,
    open: i.open,
    stored: i.stored,
    unmatched: i.unmatched.length,
    podium: i.podium.map((p) => ({
      name: i.event?.entries.find((e) => e.athleteId === p.athleteId)?.name ?? "",
      rank: p.rank,
      mark: p.mark,
    })),
  })),
});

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
    }).execute({ competitionSlug: formText(data, "competition"), source });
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
      eventSlug: formText(data, "event"),
      text: formText(data, "text").slice(0, MAX_PASTE_CHARS + 1),
      correct: data.get("correct") === "on",
      confirmOutOfRange: data.get("confirmOutOfRange") === "on",
    });
    return { sent: true } as const;
  });
  if ("sent" in outcome) {
    publicDataChanged("result");
    revalidatePath("/admin");
  }
  return outcome;
}
