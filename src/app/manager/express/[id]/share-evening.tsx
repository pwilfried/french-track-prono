"use client";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { useInviteShare } from "@/components/leagues/share-invite";

const t = messages.managerExpressPlay;

/** « Partager le lien » of the evening (boards/2039 view 7): the share sheet, or a copy. */
export function ShareEvening({ path }: { path: string }) {
  const { copied, share } = useInviteShare({ path, title: t.shareTitle, text: t.shareText });
  return (
    <button type="button" onClick={share} className={GAME_OUTLINE_BUTTON}>
      {copied ? t.copied : t.share}
    </button>
  );
}
