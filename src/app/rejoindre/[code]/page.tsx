import Link from "next/link";

import { leagueInvite, leagueInviteJokers } from "@/application/leagues";
import { LeagueJokerList } from "@/components/leagues/joker-choice";
import { JoinByLinkForm } from "@/components/leagues/league-forms";
import { LeagueHero } from "@/components/leagues/league-hero";
import { buttonVariants } from "@/components/ui/button";
import { formatInviteCode, normalizeInviteCode } from "@/domain/league";
import { jokerValuesOf } from "@/domain/joker-values";
import { jokerSetOf } from "@/domain/league-joker-choice";

import { leaguePorts } from "../../ligues/data";
import { messages } from "../../messages.fr";
import { loadScale } from "../../scale";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../suspension";

/**
 * Invite link `/rejoindre/K7M2QX`: a visitor signs in first and comes back here; a player joins with
 * one tap. The league's name stays hidden until then (only members can read a league). A league
 * that has started is closed to newcomers (#780): the page says so instead of the button. The
 * league's jokers come before the button (#2043), a code typed by hand leads here too; never its
 * name nor its players.
 */
async function InviteLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = normalizeInviteCode(decodeURIComponent(raw));
  const { leagues } = await leaguePorts(`/rejoindre/${raw}`);
  const status = code ? await leagueInvite({ leagues }).execute({ code }) : "unknown";
  // A known code: reading its jokers counts no wrong attempt.
  const jokers =
    code && (status === "open" || status === "member")
      ? await leagueInviteJokers({ leagues }).execute({ code })
      : null;
  const set = jokers ? jokerSetOf(jokers) : null;

  return (
    <main id="main" className="flex flex-1 flex-col">
      <LeagueHero title={messages.leagues.inviteTitle} subtitle={messages.leagues.inviteSubtitle} />
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
        <SuspensionBanner />
        {code && (status === "open" || status === "member") ? (
          <>
            <p className="rounded-card bg-muted p-4">
              {messages.leagues.invited(formatInviteCode(code))}
            </p>
            {jokers && jokers.length > 0 && (
              <section aria-labelledby="invite-jokers" className="flex flex-col gap-3">
                <h2 id="invite-jokers" className="text-xl font-extrabold">
                  {messages.leagueJokers.invite.title(
                    set ? messages.leagueJokers.choose.setName[set] : null,
                    jokers.length,
                  )}
                </h2>
                <LeagueJokerList jokers={jokers} values={jokerValuesOf(await loadScale())} />
                <p className="text-sm text-muted-foreground">{messages.leagueJokers.invite.note}</p>
              </section>
            )}
            <JoinByLinkForm code={code} />
            <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
              {messages.leagues.inviteNote}
            </p>
          </>
        ) : status === "nothing_left" ? (
          <>
            <p role="alert" className="rounded-card bg-muted p-4 font-semibold text-accent-text">
              {messages.errors.LEAGUE_NOTHING_LEFT}
            </p>
            <Link href="/ligues?onglet=decouvrir" className={`${buttonVariants()} w-full`}>
              {messages.leagues.nothingLeftJoinPublic}
            </Link>
            <Link href="/ligues/creer" className={`${buttonVariants({ variant: "muted" })} w-full`}>
              {messages.leagues.create}
            </Link>
          </>
        ) : (
          <>
            <p role="alert" className="rounded-card bg-muted p-4 font-semibold text-accent-text">
              {status === "too_many"
                ? messages.errors.LEAGUE_TOO_MANY_ATTEMPTS
                : messages.errors.LEAGUE_CODE_UNKNOWN}
            </p>
            <Link
              href="/ligues/rejoindre"
              className={`${buttonVariants({ variant: "muted" })} w-full`}
            >
              {messages.leagues.join}
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

export default withSuspension(InviteLinkPage);
