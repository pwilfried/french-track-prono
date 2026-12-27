import Link from "next/link";

import { checkManagerInvite, type ManagerInvite } from "@/application/manager-leagues";
import { BackHeader } from "@/components/game/back-header";
import { LeagueJokerList } from "@/components/leagues/joker-choice";
import { buttonVariants } from "@/components/ui/button";
import { jokerValuesOf } from "@/domain/joker-values";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { loadScale } from "../../scale";
import { managerPorts } from "../data";
import { JoinManagerLeagueForm } from "../join-forms";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../suspension";

/**
 * Joining a Manager league with its code; the invite link fills it in (`?code=K7M2QX`, #420). A
 * league whose mercato is open or that is full says so instead of the button (#781); an open one
 * tells its format and its jokers before the player joins (#2100, #2212).
 */
async function JoinManagerLeaguePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  const initialCode = typeof code === "string" ? code : "";
  const ports = await managerPorts(
    initialCode
      ? `/manager/rejoindre?code=${encodeURIComponent(initialCode)}`
      : "/manager/rejoindre",
  );
  // The database refuses anyway: when the status cannot be read, the form stays.
  const fallback: ManagerInvite = { status: "open", season: null };
  const {
    status,
    season,
    jokers = [],
  } = initialCode
    ? await readOr(
        "manager invite status",
        checkManagerInvite(ports).execute({ code: initialCode }),
        fallback,
      )
    : fallback;
  const closed =
    status === "mercato_open"
      ? messages.errors.MERCATO_OPEN
      : status === "full"
        ? messages.errors.MANAGER_LEAGUE_FULL
        : null;
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader
          href="/manager"
          label={messages.manager.back}
          title={messages.manager.joinTitle}
          subtitle={messages.manager.joinSubtitle}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
        <SuspensionBanner />
        {closed ? (
          <>
            <p
              role="alert"
              className="rounded-card bg-game-card p-4 font-semibold text-game-alert-text ring-1 ring-game-line"
            >
              {closed}
            </p>
            <Link href="/manager" className={`${buttonVariants({ variant: "muted" })} w-full`}>
              {messages.manager.joinClosedNext}
            </Link>
          </>
        ) : (
          <>
            {status === "open" && season && (
              <p
                role="status"
                className="rounded-card bg-game-card p-4 text-sm ring-1 ring-game-line"
              >
                {messages.manager.formatSentence(season.legs, season.duelDays, season.bonusDays)}
              </p>
            )}
            {status === "open" && jokers.length > 0 && (
              <section aria-labelledby="invite-jokers" className="flex flex-col gap-3">
                <h2
                  id="invite-jokers"
                  className="font-game text-2xl leading-none font-black uppercase"
                >
                  {messages.managerJokers.invite.title(jokers.length)}
                </h2>
                <LeagueJokerList
                  jokers={jokers}
                  game="manager"
                  values={jokerValuesOf(await loadScale())}
                />
                <p className="text-[13px] leading-snug text-game-ink-soft">
                  {messages.managerJokers.invite.note}
                </p>
              </section>
            )}
            <JoinManagerLeagueForm initialCode={initialCode} />
          </>
        )}
      </div>
    </main>
  );
}

export default withSuspension(JoinManagerLeaguePage);
