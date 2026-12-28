import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getProfile } from "@/application/get-profile";
import { listEvents } from "@/application/list-events";
import { showWelcomeTour } from "@/application/welcome-tour";
import { WelcomeTour } from "@/components/welcome/welcome-tour";
import { nextAction } from "@/domain/home";
import { eventReturnPath, safeRedirectPath } from "@/domain/redirect";
import { createSupabaseWelcomeTourRepository } from "@/infra";

import { currentCompetition, loadCompetitions } from "../competition";
import { publicEventReader } from "../public-data";
import { getCurrentUser, getSessionClient, getSessionProfiles } from "../session";
import { leaveWelcomeTourAction } from "./actions";

/** The next open final of the coming competitions, for « Faire mon premier prono »; else null. */
async function nextFinalPath(now: Date): Promise<string | null> {
  const [{ coming }, current] = await Promise.all([loadCompetitions(), currentCompetition()]);
  const slugs = [...new Set([current.slug, ...coming.map((c) => c.slug)])];
  const events = await Promise.all(
    slugs.map((competitionSlug) =>
      listEvents({ events: publicEventReader() })
        .execute({ competitionSlug })
        .catch((error: unknown) => {
          if (error instanceof UseCaseError) return [];
          throw error;
        }),
    ),
  );
  const action = nextAction({ events: events.flat(), predicted: new Set(), competitions: [], now });
  return action?.kind === "predict" ? `/epreuves/${action.final.slug}` : null;
}

/**
 * The welcome tour (#1340): right after the profile is created, once. `revoir` shows it again
 * (« Revoir la visite », settings); `next` is the page the player came for.
 */
export default async function WelcomeTourPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; revoir?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);
  const self = `/visite?${new URLSearchParams({ next, ...(params.revoir ? { revoir: "1" } : {}) })}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(self)}`);
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent(next)}`);

  let shown: boolean;
  try {
    shown = await showWelcomeTour({
      tours: createSupabaseWelcomeTourRepository(await getSessionClient()),
    }).execute({ userId: user.userId, replay: params.revoir !== undefined });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    // The marker cannot be read: better no tour than a tour that may come back again.
    shown = false;
  }
  if (!shown) redirect(next);

  // The event the player came from is their first prediction; else the next open final.
  const firstPrediction = eventReturnPath(next) ?? (await nextFinalPath(new Date()));

  return (
    <main id="main" className="flex flex-1 flex-col">
      <WelcomeTour
        firstPredictionHref={firstPrediction}
        skipTo={next}
        exit={leaveWelcomeTourAction}
      />
    </main>
  );
}
