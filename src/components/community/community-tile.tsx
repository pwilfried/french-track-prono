import type { ReactNode } from "react";

import { Calendar, Cards, Flag, Mic, Target } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import type { Announcement } from "@/domain/community";
import { cn } from "@/lib/utils";

/** The card surface of the community page, on the game direction. */
export const COMMUNITY_CARD = "rounded-2xl border border-game-edge bg-game-card px-3.5 py-3";

/** A section title of the community page: a big title of the game direction (#2354). */
export const GAME_SECTION_HEADING = `${PAGE_TITLE} text-2xl break-words`;

/** The round badge holding a line icon (#1727): night tile, the colour of the text. */
export function TileIcon({ children, red = false }: { children: ReactNode; red?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-full text-xl",
        red ? "bg-game-action text-white" : "bg-game-tile text-game-ink",
      )}
    >
      {children}
    </span>
  );
}

/** The line drawing of each kind of announcement: a microphone for an episode, and so on. */
export function AnnouncementGlyph({ kind }: { kind: Announcement["kind"] }) {
  const Glyph = {
    episode: Mic,
    competition_open: Flag,
    schedule: Calendar,
    scale: Target,
    joker: Cards,
  }[kind];
  return <Glyph />;
}

export const ChallengeGlyph = Target;
