import { getMyPredictionsToDo } from "@/application/my-predictions";
import { getReturnedJokers } from "@/application/returned-jokers";
import { getMyPrediction } from "@/application/save-prediction";
import { ErrorNotice } from "@/components/error-notice";
import { CancelledFinal } from "@/components/final-result/cancelled-final";
import type { EventDetail } from "@/domain/event";
import type { Cancellation } from "@/domain/event-cancellation";
import {
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseMyPredictionsReader,
  createSupabasePredictionRepository,
  type CurrentUser,
} from "@/infra";

import { readOr } from "../../read-or";
import { getSessionClient } from "../../session";
import { nameOfAthlete } from "./final-result-names";

/** A cancelled final (#2302): why; signed in, my podium, my jokers back and the next final. */
export async function CancelledSection({
  event,
  cancellation,
  user,
}: {
  event: EventDetail;
  cancellation: Cancellation;
  user: CurrentUser | null;
}) {
  if (!user) {
    return <CancelledFinal cancellation={cancellation} podium={null} jokers={[]} nextHref={null} />;
  }
  const client = await getSessionClient();
  const userId = user.userId;
  // The jokers and the next final only hide when they cannot be read.
  const [mine, jokers, next] = await Promise.all([
    readOr(
      "prediction of a cancelled final",
      getMyPrediction({ predictions: createSupabasePredictionRepository(client) }).execute({
        userId,
        eventId: event.id,
      }),
      "error" as const,
    ),
    readOr(
      "jokers given back",
      getReturnedJokers({
        leagues: createSupabaseLeagueRepository(client),
        jokers: createSupabaseLeagueJokerRepository(client),
      }).execute({ userId, eventId: event.id, competitionSlug: event.competitionSlug ?? "" }),
      [],
    ),
    readOr(
      "next final to predict",
      getMyPredictionsToDo({ reader: createSupabaseMyPredictionsReader(client) }).execute({
        userId,
      }),
      [],
    ),
  ]);
  const nameOf = nameOfAthlete(event);
  return (
    <div className="flex flex-col gap-3">
      <CancelledFinal
        cancellation={cancellation}
        podium={
          mine && mine !== "error"
            ? [mine.podium.first, mine.podium.second, mine.podium.third].map(nameOf)
            : null
        }
        jokers={jokers}
        nextHref={next[0] ? `/epreuves/${next[0].eventSlug}` : null}
      />
      {mine === "error" && <ErrorNotice retryHref={`/epreuves/${event.slug}`} />}
    </div>
  );
}
