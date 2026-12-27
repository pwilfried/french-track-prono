import { SkeletonBar, SkeletonCard, SkeletonTabs } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** The profile while it loads (#1855, #2582): the bust on the track, the card, the tabs, figures. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.profile}>
      <div
        aria-hidden
        className="relative -mx-4 -mt-5 h-[316px] overflow-hidden bg-game-night sm:mt-0 sm:rounded-t-[20px]"
      >
        <span className="absolute inset-x-0 bottom-0 h-2/5 bg-game-tartan/60" />
        <span className="skeleton-sweep absolute bottom-28 left-1/2 size-24 -translate-x-1/2 rounded-full bg-game-tile" />
        <span className="skeleton-sweep absolute bottom-0 left-1/2 h-28 w-40 -translate-x-1/2 rounded-t-[48px] bg-game-tile" />
      </div>
      <SkeletonCard className="relative -mx-4 -mt-9 flex flex-col items-center gap-3 p-4">
        <SkeletonBar className="h-8 w-2/3" />
        <SkeletonBar className="w-2/5" />
        <span className="grid w-full grid-cols-2 gap-2">
          <SkeletonBar className="h-20" />
          <SkeletonBar className="h-20" />
          <SkeletonBar className="h-12" />
          <SkeletonBar className="h-12" />
        </span>
      </SkeletonCard>
      <SkeletonTabs count={3} />
      <div className="grid grid-cols-4 gap-1.5">
        {Array.from({ length: 4 }, (_, i) => (
          <SkeletonCard key={i} className="h-20" />
        ))}
      </div>
    </PageSkeleton>
  );
}
