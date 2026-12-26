import Link from "next/link";

import { BackHeader } from "@/components/game/back-header";
import { ChevronRight, Globe } from "@/components/game/icons";
import { JoinLeagueForm } from "@/components/leagues/league-forms";

import { messages } from "../../messages.fr";
import { leaguePorts } from "../data";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../suspension";

async function JoinLeaguePage() {
  await leaguePorts("/ligues/rejoindre");
  const text = messages.leagues;
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader
          href="/ligues"
          label={text.back}
          title={text.joinTitle}
          subtitle={text.joinSubtitle}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-[18px] px-4 py-6">
        <SuspensionBanner />
        <JoinLeagueForm />
        <div
          aria-hidden="true"
          className="flex items-center gap-2.5 text-[13px] text-game-ink-soft"
        >
          <span className="h-px flex-1 bg-game-edge" />
          {text.noCode}
          <span className="h-px flex-1 bg-game-edge" />
        </div>
        <Link
          href="/ligues?onglet=decouvrir"
          className="flex min-h-[72px] items-center gap-3 rounded-[18px] bg-game-card p-3.5 ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-game-gold text-game-night">
            <Globe className="size-[22px]" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <b className="text-[15px]">{text.discoverTitle}</b>
            <span className="text-[13px] text-game-ink-soft">{text.discoverText}</span>
          </span>
          <ChevronRight className="size-[18px] shrink-0" />
        </Link>
      </div>
    </main>
  );
}

export default withSuspension(JoinLeaguePage);
