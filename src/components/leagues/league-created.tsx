import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Check, Globe, Lock } from "@/components/game/icons";

import { ShareInvite } from "./share-invite";

const text = messages.leagues;

const CHECKER = {
  backgroundImage:
    "linear-gradient(45deg,var(--game-finish) 25%,transparent 25%,transparent 75%,var(--game-finish) 75%),linear-gradient(45deg,var(--game-finish) 25%,#f8f8f8 25%,#f8f8f8 75%,var(--game-finish) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 8px 8px",
} as const;

/** The track and its finish line: decorative, same on both themes (game objects do not change). */
function TrackBand() {
  return (
    <div aria-hidden="true" className="relative h-[120px] overflow-hidden bg-game-tartan">
      <div className="absolute inset-0 bg-[repeating-linear-gradient(180deg,transparent_0_28px,rgb(255_255_255/0.85)_28px_30px)]" />
      <div className="absolute inset-y-0 left-1/2 w-4 -translate-x-1/2" style={CHECKER} />
    </div>
  );
}

/**
 * The screen after a league is created (#1617): the track and its finish line, « Ligue créée » in
 * green, the league name, the code on a bib with « Copier le code » and « Partager », a reminder
 * of who can enter, and « Voir ma ligue ».
 */
export function LeagueCreated({
  leagueId,
  name,
  code,
  isPublic,
}: {
  leagueId: string;
  name: string;
  code: string;
  isPublic: boolean;
}) {
  const Icon = isPublic ? Globe : Lock;
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <TrackBand />
      <div className="mx-auto flex w-full max-w-md flex-col gap-[18px] px-4 pt-[22px] pb-7">
        <div className="flex flex-col gap-1.5">
          <p
            role="status"
            className="flex items-center gap-1.5 text-sm font-extrabold text-game-win-text"
          >
            <Check className="size-4" />
            {text.created}
          </p>
          <h1 className="font-game text-[42px] leading-[0.95] font-black break-words uppercase [overflow-wrap:anywhere]">
            {name}
          </h1>
          <p className="text-[15px] leading-snug text-game-ink-soft">
            {isPublic ? text.createdTextPublic : text.createdText}
          </p>
        </div>
        <ShareInvite code={code} leagueName={name} isPublic={isPublic} />
        <p className="flex gap-2.5 rounded-2xl bg-game-card p-3.5 text-[13px] leading-snug text-game-ink-soft ring-1 ring-game-edge">
          <Icon className="mt-px size-[18px] shrink-0" />
          <span>{isPublic ? text.createdPublicNote : text.createdPrivateNote}</span>
        </p>
        <Link
          href={`/ligues/${leagueId}`}
          className="flex min-h-[52px] items-center justify-center rounded-2xl bg-game-card text-[15px] font-extrabold ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          {text.seeLeague}
        </Link>
      </div>
    </main>
  );
}
