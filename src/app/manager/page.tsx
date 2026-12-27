import Link from "next/link";
import { PAGE_TITLE, SECTION_TITLE } from "@/components/game/section-title";

import { UseCaseError } from "@/application/errors";
import { listMySeasons, type MySeason } from "@/application/manager-home";
import {
  listMyManagerLeagues,
  listPublicManagerLeagues,
  type ManagerLeague,
  type PublicManagerLeague,
} from "@/application/manager-leagues";
import {
  listReplacementInvitations,
  type ReplacementInvitation,
} from "@/application/manager-replacement";
import { ErrorNotice } from "@/components/error-notice";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { FinishedLeagues } from "@/components/leagues/finished-leagues";
import { ManagerStart, RulesLink } from "@/components/manager/manager-home";
import { ManagerLeagueCard } from "@/components/manager/manager-league-card";
import { ManagerTutorialGate } from "@/components/manager/manager-tutorial";
import { ManagerDemo, VisitorTeaser } from "@/components/shell/visitor-teaser";
import { buttonVariants } from "@/components/ui/button";
import { createSupabaseManagerLineups, createSupabaseManagerSeasonRepository } from "@/infra";

import { messages } from "../messages.fr";
import { getCurrentUser, getSessionClient } from "../session";
import { readOr } from "../read-or";
import { managerPorts, replacementPorts } from "./data";
import { JoinPublicManagerLeagueForm, JoinWithCodeForm } from "./join-forms";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../suspension";

const text = messages.manager;

/** « Comment ça marche ? »: the page with the tutorial open (#616). */
const TUTORIAL_HREF = "/manager?tutoriel=1";

/**
 * French Track Manager (#419): « Créer » and « Rejoindre », then the player's Manager leagues, one
 * card each with its phase, the player's place, the next deadline and what waits for them; a card
 * enters the league (#774). Until the player has one, the mode in one line, the ways in and the
 * steps. The presentation in three screens opens over it at the first visit of a player without a
 * Manager league, then on demand (#616, #802, #988). A visitor sees what the Manager is, an example and « Se connecter » (#934).
 */
async function ManagerPage({
  searchParams,
}: {
  searchParams: Promise<{
    tutoriel?: string | string[];
    quittee?: string | string[];
    supprimee?: string | string[];
    refusee?: string | string[];
  }>;
}) {
  if (!(await getCurrentUser())) {
    return (
      <VisitorTeaser title={text.title} intro={messages.visitorTeaser.manager.text} back="/manager">
        <ManagerDemo />
        <RulesLink />
      </VisitorTeaser>
    );
  }
  const ports = await managerPorts("/manager");
  const { tutoriel, quittee, supprimee, refusee } = await searchParams;
  let leagues: ManagerLeague[] | "error";
  let publics: PublicManagerLeague[] = [];
  let seasons: MySeason[] | "error" = [];
  const now = new Date();
  // An invitation to take a team (#1984) shows above the leagues; its error hides nothing.
  const invitations = readOr(
    "manager replacement invitations",
    replacementPorts().then((p) => listReplacementInvitations(p).execute()),
    [] as ReplacementInvitation[],
  );
  try {
    [leagues, publics, seasons] = await Promise.all([
      listMyManagerLeagues(ports).execute(),
      listPublicManagerLeagues(ports).execute(),
      mySeasons(ports, now),
    ]);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    leagues = "error";
  }
  // A Manager league is finished once its season is over: the champion is known (#2045).
  const seasonOf = (id: string) =>
    seasons === "error" ? null : (seasons.find((s) => s.leagueId === id) ?? null);
  const isFinished = (league: ManagerLeague) => seasonOf(league.id)?.step === "champion";
  const renderLeague = (league: ManagerLeague) => (
    <li key={league.id}>
      <ManagerLeagueCard league={league} season={seasonOf(league.id)} now={now} />
    </li>
  );
  const ongoing = leagues === "error" ? [] : leagues.filter((l) => !isFinished(l));
  const finished = leagues === "error" ? [] : leagues.filter(isFinished);
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      {/* A new instance each time « Comment ça marche ? » asks for it again. */}
      <ManagerTutorialGate
        key={String(tutoriel !== undefined)}
        open={tutoriel !== undefined}
        hasLeague={leagues !== "error" && leagues.length > 0}
      />
      <header className="mx-auto flex w-full max-w-md flex-col gap-1 px-4 pt-5">
        <h1 className={`${PAGE_TITLE} text-[46px]`}>{text.title}</h1>
        <p className="text-sm text-game-ink-soft">{text.slogan}</p>
      </header>
      <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-6">
        <SuspensionBanner />
        {refusee !== undefined && (
          <p
            role="status"
            className="rounded-card bg-game-card p-4 text-sm font-semibold ring-1 ring-game-line"
          >
            {text.replace.refused}
          </p>
        )}
        {(await invitations).map((invitation) => (
          <section
            key={invitation.id}
            aria-label={text.replace.received(invitation.leaving.pseudo, invitation.leagueName)}
            className="flex flex-col gap-3 rounded-card bg-game-card p-4 ring-2 ring-game-gold-stroke"
          >
            <p className="font-semibold">
              {text.replace.received(invitation.leaving.pseudo, invitation.leagueName)}
            </p>
            <Link href={`/manager/invitations/${invitation.id}`} className={GAME_ACTION_BUTTON}>
              {text.replace.see}
            </Link>
          </section>
        ))}
        {quittee !== undefined && (
          <p
            role="status"
            className="rounded-card bg-game-card p-4 text-sm font-semibold ring-1 ring-game-line"
          >
            {text.leave.done}
          </p>
        )}
        {supprimee !== undefined && (
          <p
            role="status"
            className="rounded-card bg-game-card p-4 text-sm font-semibold ring-1 ring-game-line"
          >
            {text.remove.done}
          </p>
        )}
        {leagues !== "error" && leagues.length === 0 ? (
          // The empty state: the mode in one line, « Créer » and « Rejoindre », the steps (#606).
          <ManagerStart />
        ) : (
          <>
            {leagues === "error" ? (
              <ErrorNotice retryHref="/manager" message={messages.errors.LEAGUES_UNAVAILABLE} />
            ) : (
              <>
                <h2 className={`pt-4 ${SECTION_TITLE}`}>{text.mine}</h2>
                {seasons === "error" && (
                  <ErrorNotice
                    retryHref="/manager"
                    message={messages.errors.MANAGER_SEASON_UNAVAILABLE}
                  />
                )}
                <ul aria-label={text.mine} className="flex flex-col gap-2">
                  {ongoing.map(renderLeague)}
                </ul>
                <FinishedLeagues
                  title={messages.leagues.seasons.closedGroup(finished.length)}
                  moreLabel={messages.leagues.seasons.closedMore}
                  items={finished.map(renderLeague)}
                />
              </>
            )}
            <section aria-labelledby="join-code" className="flex flex-col gap-2 pt-4">
              <h2 id="join-code" className={`${PAGE_TITLE} text-2xl`}>
                {text.joinCodeTitle}
              </h2>
              <JoinWithCodeForm />
            </section>
            <Link
              href="/manager/creer"
              className={`${buttonVariants()} h-auto min-h-12 whitespace-normal rounded-xl bg-game-action px-3 py-2 text-center font-game text-xl font-extrabold text-white uppercase shadow-[0_3px_0_var(--game-action-shadow)] hover:bg-game-action`}
            >
              {text.create}
            </Link>
          </>
        )}
        <Link
          href={TUTORIAL_HREF}
          className="inline-flex min-h-11 items-center justify-center text-sm font-bold underline underline-offset-4"
        >
          {text.tutorial.open}
        </Link>

        {leagues !== "error" && (
          <section aria-labelledby="public-manager" className="flex flex-col gap-2 pt-4">
            <h2 id="public-manager" className={SECTION_TITLE}>
              {text.publicTitle}
            </h2>
            {publics.length === 0 ? (
              <p className="rounded-card bg-game-card p-4 text-sm text-game-ink-soft ring-1 ring-game-line">
                {/* The player's own public leagues are not listed (#496). */}
                {leagues.some((league) => league.isPublic) ? text.publicNoOther : text.publicEmpty}
              </p>
            ) : (
              <ul aria-labelledby="public-manager" className="flex flex-col gap-2">
                {publics.map((league) => (
                  <li
                    key={league.id}
                    className="flex min-h-16 items-center gap-3 rounded-card bg-game-card p-3.5 ring-1 ring-game-line"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-game text-xl leading-none font-extrabold break-words uppercase">
                        {league.name}
                      </span>
                      <span className="block text-sm text-game-ink-soft">
                        {text.participantsCount(league.memberCount, league.target)}
                      </span>
                      {league.season && (
                        <span className="block text-sm text-game-ink-soft">
                          {text.formatSentence(
                            league.season.legs,
                            league.season.duelDays,
                            league.season.bonusDays,
                          )}
                        </span>
                      )}
                    </span>
                    <JoinPublicManagerLeagueForm id={league.id} name={league.name} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

/** The season of each of the player's leagues (#774); their error does not hide the leagues. */
async function mySeasons(
  ports: Awaited<ReturnType<typeof managerPorts>>,
  now: Date,
): Promise<MySeason[] | "error"> {
  try {
    const client = await getSessionClient();
    return await listMySeasons({
      ...ports,
      season: createSupabaseManagerSeasonRepository(client),
      lineups: createSupabaseManagerLineups(client),
    }).execute({ now: now.toISOString() });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return "error";
  }
}

export default withSuspension(ManagerPage);
