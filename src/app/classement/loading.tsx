import { SkeletonBar, SkeletonBib, SkeletonTabs } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { cn } from "@/lib/utils";

import { messages } from "../messages.fr";

const MEDALS = ["bg-game-medal-gold", "bg-game-medal-silver", "bg-game-medal-bronze"];

/** The rankings while they load (#824, #1855): the view selector, then rows with a medal dot. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.leaderboard.loading}>
      <SkeletonBar className="h-8 w-3/5" />
      <SkeletonTabs count={3} />
      <div aria-hidden className="overflow-hidden rounded-xl bg-game-card ring-1 ring-game-edge">
        {Array.from({ length: 9 }, (_, i) => (
          <div
            key={i}
            className={cn(
              "skeleton-sweep flex h-[50px] items-center gap-2.5 px-3",
              i > 0 && "border-t border-game-edge",
              i === 5 && "bg-game-highlight",
            )}
          >
            <span className={cn("size-2.5 rounded-full", MEDALS[i] ?? "bg-transparent")} />
            <SkeletonBib className="h-6 w-8" />
            <span className="flex-1">
              <SkeletonBar className="h-3 w-3/5" />
            </span>
            <span className="h-4 w-10 rounded bg-game-gold/35" />
          </div>
        ))}
      </div>
    </PageSkeleton>
  );
}
