"use client";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { useInviteShare } from "@/components/leagues/share-invite";

/** Shares the link of a championship game with a line of text, never what the player answered. */
export function ShareLink({
  path,
  title,
  line,
  label,
  primary = false,
}: {
  path: string;
  title: string;
  line: string;
  label: string;
  /** The red button: sharing is the next thing to do on this screen. */
  primary?: boolean;
}) {
  const { copied, share } = useInviteShare({ path, title, text: line });
  return (
    <>
      <button
        type="button"
        onClick={share}
        className={primary ? `${GAME_ACTION_BUTTON} font-game uppercase` : GAME_OUTLINE_BUTTON}
      >
        {label}
      </button>
      <p role="status" className="text-center text-sm text-game-ink-soft empty:hidden">
        {copied ? messages.championship.linkCopied : ""}
      </p>
    </>
  );
}
