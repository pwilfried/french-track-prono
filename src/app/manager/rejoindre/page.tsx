import Link from "next/link";

import { checkManagerInvite } from "@/application/manager-leagues";
import { BackHeader } from "@/components/game/back-header";
import { buttonVariants } from "@/components/ui/button";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { managerPorts } from "../data";
import { JoinManagerLeagueForm } from "../join-forms";

/**
 * Joining a Manager league with its code; the invite link fills it in (`?code=K7M2QX`, #420). A
 * league whose mercato is open or that is full says so instead of the button (#781); an open one
 * tells its format before the player joins (#2100).
 */
export default async function JoinManagerLeaguePage({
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
  const { status, season } = initialCode
    ? await readOr(
        "manager invite status",
        checkManagerInvite(ports).execute({ code: initialCode }),
        { status: "open" as const, season: null },
      )
    : { status: "open" as const, season: null };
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
            <JoinManagerLeagueForm initialCode={initialCode} />
          </>
        )}
      </div>
    </main>
  );
}
