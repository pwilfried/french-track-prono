"use client";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { formatInviteCode } from "@/domain/league";

import { useInviteShare } from "./share-invite";

const text = messages.leagues;

/**
 * Shown in a league where the player is still alone (#552): one big button shares the invite link
 * (or copies it), the code stays readable underneath for friends told out loud.
 */
export function InviteBanner({
  code,
  leagueName,
  isPublic = false,
}: {
  code: string;
  leagueName: string;
  /** A public league shows no code: it is found in « Découvrir » and shared by link (#1098). */
  isPublic?: boolean;
}) {
  const { copied, share } = useInviteShare({
    path: `/rejoindre/${code}`,
    title: leagueName,
    text: text.shareText(leagueName),
  });
  return (
    <section
      aria-labelledby="invite-banner-title"
      className="flex flex-col gap-3 rounded-3xl border-2 border-game-gold bg-game-card p-4 text-game-ink"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-white font-game text-3xl font-black text-game-bib-ink shadow-[inset_0_8px_0_var(--game-action)]"
        >
          <span className="pt-2">1</span>
        </span>
        <h2
          id="invite-banner-title"
          className="min-w-0 font-game text-2xl leading-none font-black break-words uppercase"
        >
          {text.aloneTitle}
        </h2>
      </div>
      <p className="text-game-ink-soft">{text.aloneText}</p>
      <button type="button" onClick={share} className={GAME_ACTION_BUTTON}>
        {text.inviteFriends}
      </button>
      <p
        role="status"
        className="text-center text-sm font-semibold text-game-ink-soft empty:hidden"
      >
        {copied ? text.linkCopied : ""}
      </p>
      {!isPublic && (
        <p className="text-center text-sm text-game-ink-soft">
          {text.orGiveCode(formatInviteCode(code))}
        </p>
      )}
    </section>
  );
}
