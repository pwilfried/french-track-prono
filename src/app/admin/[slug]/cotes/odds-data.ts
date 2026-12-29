import type { SupabaseClient } from "@supabase/supabase-js";

import { listDisciplines } from "@/application/disciplines";
import { getEventOdds } from "@/application/set-event-odds";
import { eventOddsSuggestion } from "@/application/suggest-odds";
import { tidyMark } from "@/domain/discipline";
import { startingEntries, type EventDetail } from "@/domain/event";
import { createSupabaseDisciplineRepository, createSupabaseOddsRepository } from "@/infra";

/**
 * What the odds form of an event needs, on its page and in the event checklist (#1302): the saved
 * odds, the suggested ones (#1212, they fill an empty form, never replace saved odds), and the
 * start list with each athlete's PB and SB written alike ("11,4" → "11.40").
 */
export async function loadOddsForm(event: EventDetail, client: SupabaseClient) {
  const [page, disciplines] = await Promise.all([
    getEventOdds({ odds: createSupabaseOddsRepository(client) }).execute({ eventId: event.id }),
    listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
  ]);
  const { odds: suggestion } = eventOddsSuggestion({ event, marks: page.marks, disciplines });
  const tidy = (mark: string | null) =>
    mark && event.markUnit ? tidyMark(mark, event.markUnit) : mark;
  return {
    odds: page.odds,
    suggestion,
    startList: startingEntries(event).map((e) => ({
      athleteId: e.athleteId,
      name: e.name,
      countryCode: e.countryCode,
      pr: tidy(page.marks.get(e.athleteId)?.pr ?? null),
      sb: tidy(page.marks.get(e.athleteId)?.sb ?? e.seasonBest),
    })),
  };
}
