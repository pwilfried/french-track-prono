"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { messages } from "@/app/messages.fr";
import {
  addCompetitionEvent,
  addCompetitionEvents,
  createCompetition,
  duplicateCompetition,
  publishCompetition,
  setCompetitionAthlete,
} from "@/application/create-competition";
import { listDisciplines } from "@/application/disciplines";
import { setFeaturedCompetition } from "@/application/list-competitions";
import {
  chooseNextRound,
  deleteCompetition,
  deleteCompetitionEvent,
  editCompetition,
  editCompetitionEvent,
} from "@/application/edit-competition";
import { UseCaseError } from "@/application/errors";
import { computeManagerScores } from "@/application/manager-scores";
import { recomputeCompetition } from "@/application/recompute-competition";
import { applySuggestedOdds } from "@/application/suggest-odds";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabaseCompetitionEditRepository,
  createSupabaseDisciplineRepository,
  createSupabaseEventReader,
  createSupabaseManagerScoreRepository,
  createSupabaseOddsRepository,
  createSupabaseReadinessReader,
} from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import type { PublicChange } from "../../public-cache";
import { sheetPorts } from "../[slug]/sheet-ports";
import { adminOnly } from "../guard";

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

/**
 * Runs a change, then goes to `done` or back to `back` with the error code. `stale`: the public
 * data it changes, whose cache expires at once (#693).
 */
async function change(
  back: string,
  stale: PublicChange | null,
  run: (client: Client) => Promise<string>,
) {
  const { client } = await adminOnly();
  let target: string;
  try {
    target = await run(client);
    if (stale) publicDataChanged(stale);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `${back}${back.includes("?") ? "&" : "?"}erreur=${error.code}`;
  }
  revalidatePath("/admin/competitions");
  redirect(target);
}

export async function createCompetitionAction(data: FormData) {
  await change("/admin/competitions/nouvelle", "competition", async (client) => {
    const slug = await createCompetition({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({
      name: formText(data, "name"),
      scope: formText(data, "scope"),
      venue: formText(data, "venue"),
      city: formText(data, "city"),
      countryCode: formText(data, "countryCode"),
      startsOn: formText(data, "startsOn"),
      endsOn: formText(data, "endsOn"),
    });
    return `/admin/competitions/${slug}?enregistre=1`;
  });
}

/** Publishes a draft (#1305): players see it at once (the public cache expires). */
export async function publishCompetitionAction(data: FormData) {
  const slug = formText(data, "slug");
  await change(`/admin/competitions/${slug}`, "competition", async (client) => {
    await publishCompetition({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ slug });
    return `/admin/competitions/${slug}?publiee=1`;
  });
}

/** « Dupliquer » (#1306): the copy is a draft; the admin lands on it. */
export async function duplicateCompetitionAction(data: FormData) {
  const slug = formText(data, "slug");
  await change(`/admin/competitions/${slug}`, "competition", async (client) => {
    const copy = await duplicateCompetition({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({
      slug,
      name: messages.adminCompetitions.duplicate.copyName(formText(data, "name")),
    });
    return `/admin/competitions/${copy}?enregistre=1`;
  });
}

export async function addEventAction(data: FormData) {
  const competition = formText(data, "competition");
  await change(`/admin/competitions/${competition}`, "event", async (client) => {
    await addCompetitionEvent({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({
      competition,
      discipline: formText(data, "discipline"),
      gender: formText(data, "gender"),
      round: formText(data, "round"),
      localStart: formText(data, "localStart"),
      lockMinutes: Number(formText(data, "lockMinutes")),
    });
    return `/admin/competitions/${competition}?enregistre=1`;
  });
}

export async function addTimetableAction(data: FormData) {
  const competition = formText(data, "competition");
  await change(`/admin/competitions/${competition}`, "event", async (client) => {
    let events: { discipline: string; gender: string; round: string; localStart: string }[];
    try {
      events = JSON.parse(formText(data, "events"));
      if (!Array.isArray(events)) throw new Error("not a list");
    } catch {
      throw new UseCaseError("EVENT_INVALID");
    }
    await addCompetitionEvents({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ competition, events, lockMinutes: Number(formText(data, "lockMinutes")) });
    return `/admin/competitions/${competition}?enregistre=1`;
  });
}

export async function setAthleteAction(data: FormData) {
  const competition = formText(data, "competition");
  const back = `/admin/competitions/${competition}?onglet=engages`;
  await change(back, "competition", async (client) => {
    await setCompetitionAthlete({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({
      competition,
      athleteId: formText(data, "athleteId"),
      entered: formText(data, "entered") === "1",
    });
    return `${back}&enregistre=1`;
  });
}

export async function editCompetitionAction(data: FormData) {
  const slug = formText(data, "slug");
  await change(`/admin/competitions/${slug}/modifier`, "competition", async (client) => {
    await editCompetition({
      competitions: createSupabaseCompetitionEditRepository(client),
    }).execute({
      slug,
      name: formText(data, "name"),
      scope: formText(data, "scope"),
      venue: formText(data, "venue"),
      city: formText(data, "city"),
      countryCode: formText(data, "countryCode"),
      startsOn: formText(data, "startsOn"),
      endsOn: formText(data, "endsOn"),
      // « Décaler aussi les épreuves » (#1070): the start date the page was opened with.
      shiftEventsFrom:
        formText(data, "shiftEvents") === "1" ? formText(data, "previousStartsOn") : undefined,
    });
    return `/admin/competitions/${slug}?enregistre=1`;
  });
}

export async function deleteCompetitionAction(data: FormData) {
  const slug = formText(data, "slug");
  await change(`/admin/competitions/${slug}/modifier`, "competition", async (client) => {
    await deleteCompetition({
      competitions: createSupabaseCompetitionEditRepository(client),
    }).execute({ slug });
    return "/admin/competitions?enregistre=1";
  });
}

export async function editEventAction(data: FormData) {
  const eventSlug = formText(data, "eventSlug");
  // A refusal opens the settings sheet again, with its message (#1302).
  await change(`/admin/${eventSlug}?reglages=1`, "event", async (client) => {
    await editCompetitionEvent({
      competitions: createSupabaseCompetitionEditRepository(client),
    }).execute({
      eventSlug,
      round: formText(data, "round"),
      localStart: formText(data, "localStart"),
      // A locked event sends no lock list unless it is reopened (#1207).
      lockMinutes: Number(formText(data, "lockMinutes") || 0),
      reopen: formText(data, "reopen") === "1",
      // « Corriger une erreur »: required by the database once the event is locked (#1302).
      reason: formText(data, "reason"),
    });
    revalidatePath(`/admin/${eventSlug}`);
    return `/admin/${eventSlug}?enregistre=1`;
  });
}

/** Where a round leads, when its race has several next rounds (#3048). */
export async function chooseNextRoundAction(data: FormData) {
  const eventSlug = formText(data, "eventSlug");
  await change(`/admin/${eventSlug}`, "event", async (client) => {
    await chooseNextRound({
      competitions: createSupabaseCompetitionEditRepository(client),
    }).execute({ eventSlug, next: formText(data, "next") });
    revalidatePath(`/admin/${eventSlug}`);
    return `/admin/${eventSlug}?enregistre=1`;
  });
}

export async function deleteEventAction(data: FormData) {
  const eventSlug = formText(data, "eventSlug");
  const competition = formText(data, "competition");
  await change(`/admin/${eventSlug}`, "event", async (client) => {
    await deleteCompetitionEvent({
      competitions: createSupabaseCompetitionEditRepository(client),
    }).execute({ eventSlug });
    return `/admin/competitions/${competition}?enregistre=1`;
  });
}

/**
 * Computes the Manager score of every participant playing the competition, again if need be
 * (#431), from its file or from Manager › Points (`from=points`, #1307), where it goes back.
 */
export async function computeManagerScoresAction(data: FormData) {
  const competition = formText(data, "competition");
  const back =
    formText(data, "from") === "points"
      ? "/admin/manager/points"
      : `/admin/competitions/${competition}`;
  await change(back, null, async (client) => {
    const lines = await computeManagerScores({
      scores: createSupabaseManagerScoreRepository(client),
    }).execute({ competitionSlug: competition });
    return `${back}${back === "/admin/manager/points" ? "?" : "?onglet=reglages&"}manager=${lines.length}`;
  });
}

/**
 * « Recalculer tous les points » (#1215): every final with a result, then the Manager, with the
 * scale of the competition (#1309). Asked for by the admin, never run on its own.
 */
export async function recomputeCompetitionAction(data: FormData) {
  const competition = formText(data, "competition");
  await change(`/admin/competitions/${competition}`, "result", async (client) => {
    const { finals } = await recomputeCompetition(sheetPorts(client)).execute({
      competitionSlug: competition,
    });
    return `/admin/competitions/${competition}?onglet=reglages&recalcul=${finals}`;
  });
}

/**
 * Applies the suggested odds to the open finals of a competition that have a start list and no
 * odds (#1212), then comes back with the count. Each final saved is in the admin history.
 */
export async function applySuggestedOddsAction(data: FormData) {
  const competition = formText(data, "competition");
  await change(`/admin/competitions/${competition}`, "odds", async (client) => {
    const disciplines = await listDisciplines({
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute();
    const { priced, withoutMark } = await applySuggestedOdds({
      events: createSupabaseEventReader(client),
      readiness: createSupabaseReadinessReader(client),
      odds: createSupabaseOddsRepository(client),
    }).execute({ competitionSlug: competition, disciplines, now: new Date() });
    return `/admin/competitions/${competition}?cotes=${priced}&sans-marque=${withoutMark}`;
  });
}

/** « Mettre à la une » (a slug) or « Revenir à l'automatique » (none), #1304. */
export async function setFeaturedCompetitionAction(data: FormData) {
  await change("/admin/competitions", "competition", async (client) => {
    await setFeaturedCompetition({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ slug: formText(data, "slug") || null });
    return "/admin/competitions";
  });
}
