"use server";

import { getDisciplineSheet, type DisciplineSheetView } from "@/application/discipline-sheets";
import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { getEventOdds } from "@/application/set-event-odds";
import {
  createPublicSupabaseClient,
  createSupabaseDisciplineSheetRepository,
  createSupabaseOddsRepository,
} from "@/infra";

import { publicEventReader } from "../../public-data";

/**
 * The sheet of the discipline of an event (#1352), read when it opens over the event card or
 * page: its texts, its records for the sex of the event, its favourites. Public data only.
 */
export async function disciplineSheetAction(
  slug: string,
): Promise<DisciplineSheetView | null | "error"> {
  try {
    const client = createPublicSupabaseClient();
    const event = await getEvent({ events: publicEventReader() }).execute({
      competitionSlug: null,
      eventSlug: slug,
    });
    const odds = event.oddsRequired
      ? (
          await getEventOdds({ odds: createSupabaseOddsRepository(client) }).execute({
            eventId: event.id,
          })
        ).odds
      : null;
    return await getDisciplineSheet({
      sheets: createSupabaseDisciplineSheetRepository(client),
    }).execute({ event, odds });
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}
