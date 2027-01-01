"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { removeFrenchTrackPick, setFrenchTrackPick } from "@/application/frenchtrack";
import { getEvent } from "@/application/get-event";
import { promoteToNextRound } from "@/application/promote-to-next-round";
import { setEventOdds } from "@/application/set-event-odds";
import { startingEntries } from "@/domain/event";
import { parseOdds } from "@/domain/odds";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { importStartList, type ImportEntry } from "@/application/import-start-list";
import { cancelCompetitionRest, cancelEvent, restoreEvent } from "@/application/cancel-event";
import { recomputeResultSheet } from "@/application/save-result-sheet";
import {
  setStartList,
  type StartListEntry,
  type StartListPick,
} from "@/application/set-start-list";
import {
  createSupabaseEventCancellationRepository,
  createSupabaseEventReader,
  createSupabaseFrenchTrackRepository,
  createSupabaseOddsRepository,
  createSupabaseStartListRepository,
} from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";
import { sheetPorts } from "./sheet-ports";

/** Only errors come back: on success the action goes back to the event page, which shows the new state. */
export type AdminActionState = { error?: ErrorCode };

/** A start list to save: an error, or the athletes players picked it leaves out, to confirm. */
export type StartListActionState = AdminActionState & { toConfirm?: StartListPick[] };

/**
 * Where a step saved goes back to: the event checklist when its form sits there (`from=event`,
 * #1302), the card of the step saying so; else the step's own page.
 */
function savedStep(data: FormData, slug: string, step: "cotes" | "frenchtrack"): string {
  return formText(data, "from") === "event"
    ? `/admin/${slug}?enregistre=${step}`
    : `/admin/${slug}/${step}?enregistre=1`;
}

/**
 * « Recalculer », the fallback of the results sheet (#665): the same computation, prediction points
 * of the event then Manager scores of its competition.
 */
export async function computePointsAction(
  _: AdminActionState,
  data: FormData,
): Promise<AdminActionState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  try {
    const event = await getEvent({
      events: createSupabaseEventReader(client),
    }).execute({ competitionSlug: null, eventSlug: slug });
    await recomputeResultSheet(sheetPorts(client)).execute({
      eventId: event.id,
      competitionSlug: event.competitionSlug ?? null,
      final: event.round === "final",
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("result");
  revalidatePath("/admin");
  redirect(`/admin/${slug}`);
}

type CancellationPorts = Parameters<typeof cancelEvent>[0];

const cancellationPorts = (
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
): CancellationPorts => ({
  cancellations: createSupabaseEventCancellationRepository(client),
  scores: sheetPorts(client).scores,
});

/** « Annuler l'épreuve » and « Rétablir l'épreuve » (#2302), then back on the page of the event. */
async function changeCancellation(
  slug: string,
  change: (
    ports: CancellationPorts,
    event: { eventSlug: string; competitionSlug: string | null },
  ) => Promise<void>,
): Promise<AdminActionState> {
  const { client } = await adminOnly();
  try {
    const event = await getEvent({
      events: createSupabaseEventReader(client),
    }).execute({ competitionSlug: null, eventSlug: slug });
    await change(cancellationPorts(client), {
      eventSlug: slug,
      competitionSlug: event.competitionSlug ?? null,
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("result");
  revalidatePath("/admin");
  redirect(`/admin/${slug}`);
}

export async function cancelEventAction(
  _: AdminActionState,
  data: FormData,
): Promise<AdminActionState> {
  return changeCancellation(formText(data, "slug"), (ports, event) =>
    cancelEvent(ports).execute({
      ...event,
      reason: formText(data, "reason"),
      note: formText(data, "note"),
    }),
  );
}

export async function restoreEventAction(
  _: AdminActionState,
  data: FormData,
): Promise<AdminActionState> {
  return changeCancellation(formText(data, "slug"), (ports, event) =>
    restoreEvent(ports).execute(event),
  );
}

/** « Annuler le reste de la compétition » (#2383), then back on « Soirées », which says how many. */
export async function cancelRestAction(
  _: AdminActionState,
  data: FormData,
): Promise<AdminActionState> {
  const { client } = await adminOnly();
  let cancelled: number;
  try {
    cancelled = await cancelCompetitionRest(cancellationPorts(client)).execute({
      competitionSlug: formText(data, "slug"),
      reason: formText(data, "reason"),
      note: formText(data, "note"),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("result");
  revalidatePath("/admin");
  redirect(`/admin?annulees=${cancelled}`);
}

/** The athletes the admin confirmed taking off the list; anything malformed confirms nobody. */
function confirmedOf(data: FormData): string[] {
  try {
    const parsed: unknown = JSON.parse(formText(data, "confirmed"));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Reads the start list the form sends as JSON; anything malformed becomes an empty list. */
function entriesOf(data: FormData): StartListEntry[] {
  try {
    const parsed: unknown = JSON.parse(formText(data, "entries"));
    if (!Array.isArray(parsed)) return [];
    return parsed.map((e: { athleteId?: unknown; seasonBest?: unknown }) => ({
      athleteId: String(e.athleteId ?? ""),
      seasonBest: typeof e.seasonBest === "string" ? e.seasonBest : null,
    }));
  } catch {
    return [];
  }
}

export async function saveStartListAction(
  _: StartListActionState,
  data: FormData,
): Promise<StartListActionState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  try {
    const result = await setStartList({
      startLists: createSupabaseStartListRepository(client),
    }).execute({
      eventId: formText(data, "eventId"),
      entries: entriesOf(data),
      confirmed: confirmedOf(data),
    });
    if (!result.saved) return { toConfirm: result.toConfirm };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("startList");
  revalidatePath(`/epreuves/${slug}`);
  redirect(`/admin/${slug}/depart?enregistre=1`);
}

/** Reads the confirmed import the form sends as JSON; anything malformed becomes an empty list. */
function importOf(data: FormData): ImportEntry[] {
  try {
    const parsed: unknown = JSON.parse(formText(data, "entries"));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(
      (e: {
        athleteId?: unknown;
        variant?: unknown;
        newAthlete?: { name?: unknown; countryCode?: unknown };
        seasonBest?: unknown;
      }) => {
        const seasonBest = typeof e.seasonBest === "string" ? e.seasonBest : null;
        return e.newAthlete
          ? {
              newAthlete: {
                name: String(e.newAthlete.name ?? ""),
                countryCode: String(e.newAthlete.countryCode ?? ""),
              },
              seasonBest,
            }
          : {
              athleteId: String(e.athleteId ?? ""),
              seasonBest,
              ...(typeof e.variant === "string" && { variant: e.variant }),
            };
      },
    );
  } catch {
    return [];
  }
}

export async function importStartListAction(
  _: StartListActionState,
  data: FormData,
): Promise<StartListActionState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  try {
    // The new athletes take the gender of the event, read by the database.
    const result = await importStartList({
      startLists: createSupabaseStartListRepository(client),
    }).execute({
      eventId: formText(data, "eventId"),
      entries: importOf(data),
      confirmed: confirmedOf(data),
    });
    if (!result.saved) return { toConfirm: result.toConfirm };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("startList");
  revalidatePath(`/epreuves/${slug}`);
  redirect(`/admin/${slug}/depart?enregistre=1`);
}

export async function promoteAction(
  _: AdminActionState & { done?: boolean },
  data: FormData,
): Promise<AdminActionState & { done?: boolean }> {
  const { client } = await adminOnly();
  try {
    await promoteToNextRound({ startLists: createSupabaseStartListRepository(client) }).execute({
      eventId: formText(data, "eventId"),
      top: Number(formText(data, "top")),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("startList");
  revalidatePath("/admin");
  return { done: true };
}

/** Reads the odds the form sends as JSON; anything malformed becomes an invalid set. */
function oddsOf(data: FormData) {
  try {
    const parsed = JSON.parse(formText(data, "odds")) as {
      proposed?: { athleteId?: unknown; odds?: unknown }[];
      other?: unknown;
    };
    return {
      proposed: (parsed.proposed ?? []).map((p) => ({
        athleteId: String(p.athleteId ?? ""),
        odds: parseOdds(String(p.odds ?? "")) ?? 0,
      })),
      other: parseOdds(String(parsed.other ?? "")) ?? 0,
    };
  } catch {
    return { proposed: [], other: 0 };
  }
}

export async function saveOddsAction(
  _: AdminActionState,
  data: FormData,
): Promise<AdminActionState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  let startList: string[] = [];
  try {
    startList = (JSON.parse(formText(data, "startList")) as unknown[]).map(String);
  } catch {
    startList = [];
  }
  try {
    await setEventOdds({ odds: createSupabaseOddsRepository(client) }).execute({
      eventId: formText(data, "eventId"),
      startList,
      odds: oddsOf(data),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("odds");
  revalidatePath(`/epreuves/${slug}`);
  redirect(savedStep(data, slug, "cotes"));
}

/** « Battez FrenchTrack » (#674): the admin posts FrenchTrack's podium, or removes the challenge. */
export async function saveFrenchTrackPickAction(
  _: AdminActionState,
  data: FormData,
): Promise<AdminActionState> {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  const eventId = formText(data, "eventId");
  const frenchTrack = createSupabaseFrenchTrackRepository(client);
  try {
    if (formText(data, "intent") === "remove") {
      await removeFrenchTrackPick({ frenchTrack }).execute({ eventId });
    } else {
      const event = await getEvent({
        events: createSupabaseEventReader(client),
      }).execute({ competitionSlug: null, eventSlug: slug });
      await setFrenchTrackPick({ frenchTrack }).execute({
        eventId: event.id,
        startList: startingEntries(event).map((e) => e.athleteId),
        podium: {
          first: formText(data, "first"),
          second: formText(data, "second"),
          third: formText(data, "third"),
        },
      });
    }
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath(`/epreuves/${slug}`);
  redirect(savedStep(data, slug, "frenchtrack"));
}
