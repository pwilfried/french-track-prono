"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  deleteRaceMeeting,
  handleRecordProposal,
  previewRaceMeeting,
  saveRaceMeeting,
  setAthleteRaceCount,
  setCompetitionRaceLevel,
  undoMeetingImport,
  type ManualLinks,
  type MeetingSource,
} from "@/application/race-history";
import { MAX_FILE_BYTES, MAX_PASTE_CHARS, type MeetingLine } from "@/domain/race-history";
import {
  createPdfDocumentReader,
  createSupabaseAthleteAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseRaceHistoryRepository,
} from "@/infra";

import { formText } from "../../form-data";
import { adminOnly } from "../guard";

type Outcome<T> = T | { error: ErrorCode };

async function ports() {
  const { client } = await adminOnly();
  return {
    client,
    races: createSupabaseRaceHistoryRepository(client),
    documents: createPdfDocumentReader(),
  };
}

/**
 * The file or the text of the form. A file is read in memory only, never written anywhere; one
 * over the limit is refused before it is read.
 */
async function sourceOf(data: FormData): Promise<MeetingSource> {
  const kind = formText(data, "source");
  if (kind === "text") {
    return { kind, text: String(data.get("text") ?? "").slice(0, MAX_PASTE_CHARS + 1) };
  }
  if (kind !== "pdf" && kind !== "html") throw new UseCaseError("MEETING_FILE_UNREADABLE");
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) throw new UseCaseError("MEETING_EMPTY");
  if (file.size > MAX_FILE_BYTES) throw new UseCaseError("MEETING_FILE_TOO_BIG");
  return { kind, bytes: new Uint8Array(await file.arrayBuffer()) };
}

async function run<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return { error: error.code };
  }
}

/** The report of a meeting (#1264): read, linked, nothing saved. */
export async function previewMeetingAction(
  data: FormData,
): Promise<Outcome<{ lines: MeetingLine[] }>> {
  const p = await ports();
  return run(async () => ({
    lines: await previewRaceMeeting(p).execute({ source: await sourceOf(data) }),
  }));
}

/** Reads the source again, saves the meeting with the links chosen by hand. */
export async function saveMeetingAction(
  data: FormData,
): Promise<Outcome<{ meetingId: string; created: number }>> {
  const p = await ports();
  const outcome = await run(async () => {
    let links: ManualLinks = {};
    try {
      const parsed: unknown = JSON.parse(formText(data, "links") || "{}");
      if (parsed && typeof parsed === "object") links = parsed as ManualLinks;
    } catch {
      links = {};
    }
    let creates: number[] = [];
    try {
      const parsed: unknown = JSON.parse(formText(data, "creates") || "[]");
      if (Array.isArray(parsed)) {
        creates = parsed.filter((n): n is number => Number.isInteger(n) && n >= 0).slice(0, 101);
      }
    } catch {
      creates = [];
    }
    let nearLinks: number[] = [];
    try {
      const parsed: unknown = JSON.parse(formText(data, "nearLinks") || "[]");
      if (Array.isArray(parsed)) {
        nearLinks = parsed.filter((n): n is number => Number.isInteger(n) && n >= 0).slice(0, 101);
      }
    } catch {
      nearLinks = [];
    }
    const meetingId = await saveRaceMeeting(p).execute({
      meetingId: formText(data, "meetingId") || null,
      name: formText(data, "name"),
      heldOn: formText(data, "heldOn"),
      level: formText(data, "level"),
      kind: formText(data, "kind"),
      source: await sourceOf(data),
      links,
      creates,
      nearLinks,
      takeRecords: formText(data, "takeRecords") === "1",
    });
    return { meetingId, created: creates.length };
  });
  if ("meetingId" in outcome) {
    revalidatePath("/admin/meetings");
    revalidatePath(`/admin/meetings/${outcome.meetingId}`);
  }
  return outcome;
}

/**
 * Undoes the athletes the last import of a meeting created (#2055). The database removes only
 * those the import wrote down, and only while nothing else uses them.
 */
export async function undoMeetingImportAction(data: FormData) {
  const { races } = await ports();
  const meetingId = formText(data, "meetingId");
  let target = `/admin/meetings/${meetingId}?annule=1`;
  try {
    await undoMeetingImport({ races }).execute({ meetingId });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/meetings/${meetingId}?erreur=${error.code}`;
  }
  revalidatePath("/admin/meetings");
  revalidatePath(`/admin/meetings/${meetingId}`);
  redirect(target);
}

export async function deleteMeetingAction(data: FormData) {
  const { races } = await ports();
  const meetingId = formText(data, "meetingId");
  let target = "/admin/meetings?supprime=1";
  try {
    await deleteRaceMeeting({ races }).execute({ meetingId });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/meetings/${meetingId}?erreur=${error.code}`;
  }
  revalidatePath("/admin/meetings");
  redirect(target);
}

/** The admin corrects the races of an athlete, on the athlete page. */
export async function setRaceCountAction(data: FormData) {
  const { races } = await ports();
  const slug = formText(data, "slug");
  let target = `/admin/athletes/${slug}?enregistre=1#courses`;
  try {
    await setAthleteRaceCount({ races }).execute({
      athleteId: formText(data, "athleteId"),
      season: formText(data, "season"),
      level: formText(data, "level"),
      count: formText(data, "count"),
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes/${slug}?erreur=${error.code}#courses`;
  }
  revalidatePath(`/admin/athletes/${slug}`);
  redirect(target);
}

/** The admin takes or refuses a PB or SB read in a PDF. */
export async function recordProposalAction(data: FormData) {
  const { client, races } = await ports();
  const slug = formText(data, "slug");
  let target = `/admin/athletes/${slug}?enregistre=1`;
  try {
    const disciplines = await listDisciplines({
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute();
    const name = formText(data, "discipline");
    await handleRecordProposal({
      races,
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({
      athleteId: formText(data, "athleteId"),
      discipline: disciplines.find((d) => d.name === name) ?? null,
      kind: formText(data, "kind"),
      take: formText(data, "take") === "1",
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes/${slug}?erreur=${error.code}`;
  }
  revalidatePath(`/admin/athletes/${slug}`);
  revalidatePath(`/athletes/${slug}`);
  redirect(target);
}

/** The admin sets the race level of a competition of the game, on its edit page. */
export async function setCompetitionLevelAction(data: FormData) {
  const { races } = await ports();
  const slug = formText(data, "slug");
  let target = `/admin/competitions/${slug}/modifier?niveau=1`;
  try {
    await setCompetitionRaceLevel({ races }).execute({
      competitionId: formText(data, "competitionId"),
      level: formText(data, "level"),
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/competitions/${slug}/modifier?erreur=${error.code}`;
  }
  revalidatePath(`/admin/competitions/${slug}/modifier`);
  redirect(target);
}
