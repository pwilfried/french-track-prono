import type { ComponentType, SVGProps } from "react";

import { messages } from "@/app/messages.fr";
import { Animal, type AnimalKind } from "@/components/band/animal";
import { Bolt, Calendar, Crystal, Eye, Flag, Target } from "@/components/game/icons";
import type { Metal } from "@/domain/trophies";
import { cn } from "@/lib/utils";

/** The ring and the drawing of each level, from the game tokens. */
const RING: Record<Metal, string> = {
  gold: "border-game-medal-gold-ink text-game-medal-gold-ink",
  silver: "border-game-medal-silver-ink text-game-medal-silver-ink",
  bronze: "border-game-medal-bronze-ink text-game-medal-bronze-ink",
};

/** The line drawing of a game badge; a family badge shows the animal of its family instead. */
export const BADGE_ICONS = {
  nostradamus: Crystal,
  chasseur: Target,
  flair: Eye,
  serie: Bolt,
  bleus: Flag,
  fidele: Calendar,
} as const satisfies Record<string, ComponentType<SVGProps<SVGSVGElement>>>;

/**
 * A badge as a medal (#1489, game direction): a ring of the colour of its level (bronze, silver,
 * gold) around the line drawing of the badge, or the animal of its family. Without a level the
 * badge is still to win: a muted ring, dimmed.
 */
export function BadgeMedal({
  animal,
  icon: Drawing,
  name,
  level,
  className = "",
}: {
  /** The animal of a family badge. */
  animal?: AnimalKind;
  /** The line drawing of a game badge. */
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  name: string;
  /** Null while the badge is still to win. */
  level: Metal | null;
  className?: string;
}) {
  const locked = level === null;
  return (
    <div
      data-level={level ?? "locked"}
      className={cn("flex w-full flex-col items-center gap-1 text-center", className)}
    >
      <span
        className={cn(
          "flex size-16 items-center justify-center rounded-full border-4 bg-game-inset",
          locked ? "border-game-ink-muted/30 text-game-ink-muted opacity-60" : RING[level],
        )}
      >
        {Drawing ? (
          <Drawing className="size-8" />
        ) : (
          <Animal
            kind={locked ? "locked" : (animal ?? "locked")}
            size="large"
            className="size-10"
          />
        )}
      </span>
      <span
        className={cn(
          "font-game text-base leading-tight font-black break-words",
          locked && "text-game-ink-muted",
        )}
      >
        {name}
      </span>
      <span className="sr-only">
        {locked ? messages.profile.badgeLocked : messages.badgeLevels.name[level]}
      </span>
    </div>
  );
}
