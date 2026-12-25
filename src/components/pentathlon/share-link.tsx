"use client";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { useInviteShare } from "@/components/leagues/share-invite";

const text = messages.pentathlon;

/** Shares the link of a pentathlon with a line of text, never the player's answers. */
export function ShareLink({ path, line, label }: { path: string; line: string; label: string }) {
  const { copied, share } = useInviteShare({ path, title: text.title, text: line });
  return (
    <>
      <button type="button" onClick={share} className={GAME_OUTLINE_BUTTON}>
        {label}
      </button>
      <p role="status" className="text-center text-sm text-game-ink-soft empty:hidden">
        {copied ? text.linkCopied : ""}
      </p>
    </>
  );
}
