"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { nextListToCheck } from "@/application/next-list-to-check";
import {
  previewResultSheet,
  saveResultSheet,
  type SheetPreview,
} from "@/application/save-result-sheet";
import {
  PERFORMANCE_STATUSES,
  RECORD_FLAGS,
  type Performance,
  type PerformanceStatus,
  type RecordFlag,
} from "@/domain/performance";
import { createSupabaseCompetitionEditRepository, createSupabaseEventReader } from "@/infra";

import { formText } from "../../../form-data";
import { publicDataChanged } from "../../../public-data";
import { adminOnly } from "../../guard";
import type { AdminActionState } from "../actions";
import { sheetPorts } from "../sheet-ports";

/** Reads the lines the form sends as JSON; anything malformed becomes an empty list. */
function linesOf(data: FormData): Performance[] {
  try {
    const parsed: unknown = JSON.parse(formText(data, "lines"));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(
      (l: {
        athleteId?: unknown;
        status?: unknown;
        place?: unknown;
        mark?: unknown;
        records?: unknown;
      }) => ({
        athleteId: String(l.athleteId ?? ""),
        status: PERFORMANCE_STATUSES.includes(l.status as PerformanceStatus)
          ? (l.status as PerformanceStatus)
          : "ok",
        place: l.place === null || l.place === "" || l.place === undefined ? null : Number(l.place),
        mark: typeof l.mark === "string" ? l.mark : null,
        records: Array.isArray(l.records)
          ? RECORD_FLAGS.filter((flag: RecordFlag) => (l.records as unknown[]).includes(flag))
          : [],
      }),
    );
  } catch {
    return [];
  }
}

/** The sheet's answer: an error, or the check before sending (#1303). */
export type SheetActionState = AdminActionState & {
  preview?: Omit<SheetPreview, "predictions">;
};

/**
 * The results sheet of an event (#665, #1303). « Vérifier avant d'envoyer » (`intent=check`)
 * computes what the sheet would give, writing nothing; « Envoyer » (`intent=send`) saves it and
 * scores it at once: prediction points, then Manager scores. The event page then shows the podium
 * and the points.
 */
export async function savePerformancesAction(
  _: SheetActionState,
  data: FormData,
): Promise<SheetActionState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  const events = createSupabaseEventReader(client);
  let checkNextList = false;
  try {
    // The unit of the discipline comes from the event itself, not from the form.
    const event = await getEvent({ events }).execute({ competitionSlug: null, eventSlug: slug });
    const sheet = {
      eventId: event.id,
      competitionSlug: event.competitionSlug ?? null,
      final: event.round === "final",
      unit: event.markUnit ?? "time",
      range: event.markRange,
      lines: linesOf(data),
      confirmOutOfRange: data.get("confirmOutOfRange") === "on",
    };
    if (formText(data, "intent") !== "send") {
      const { podium, emptyRanks, recordGaps, finishedSeasons, summary } = await previewResultSheet(
        sheetPorts(client),
      ).execute(sheet);
      return { preview: { podium, emptyRanks, recordGaps, finishedSeasons, summary } };
    }
    await saveResultSheet(sheetPorts(client)).execute(sheet);
    checkNextList =
      !sheet.final &&
      (await nextListToCheck({
        competitions: createSupabaseCompetitionEditRepository(client),
        events,
      }).execute({ eventSlug: slug, athleteIds: event.entries.map((e) => e.athleteId) }));
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("result");
  revalidatePath("/admin");
  redirect(`/admin/${slug}?enregistre=1${checkNextList ? "&tour=a-verifier" : ""}`);
}
