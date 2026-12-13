import { messages } from "@/app/messages.fr";
import type { Metal } from "@/domain/trophies";
import { cn } from "@/lib/utils";

import { Animal, type AnimalKind } from "@/components/band/animal";

/** The medal of each level, from the game tokens. */
const MEDAL: Record<Metal, string> = {
  gold: "bg-game-medal-gold",
  silver: "bg-game-medal-silver",
  bronze: "bg-game-medal-bronze",
};

/**
 * A badge as a medal (#1487, game direction): the animal of its discipline in a disc of the
 * colour of its level. Without a level the badge is still to win: a dimmed dashed disc.
 */
export function BadgeMedal({
  animal,
  name,
  level,
  className = "",
}: {
  animal: AnimalKind;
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
          "flex aspect-square w-full max-w-24 items-center justify-center rounded-full border-2",
          locked
            ? "border-dashed border-game-ink-muted bg-game-card opacity-60"
            : cn("border-game-ink/40 text-game-night", MEDAL[level]),
        )}
      >
        <Animal kind={locked ? "locked" : animal} size="large" className="size-[70%]" />
      </span>
      <span className="font-game text-sm leading-tight font-black uppercase break-words">
        {name}
      </span>
      <span className="text-xs font-semibold text-game-ink-soft">
        {locked ? messages.profile.badgeLocked : messages.badgeLevels.name[level]}
      </span>
    </div>
  );
}
