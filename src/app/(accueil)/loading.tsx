import { SkeletonBar, SkeletonCard, SkeletonLanes } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/**
 * The home while it loads (#824, game direction #1855): the tap shows at once (« Penser joueur »,
 * rule 1). It lives in the `(accueil)` group, not at the root: a root skeleton would wrap every
 * page, so a page that answers « not found » would stream with a 200, and the back-office would
 * render after its menu.
 */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.page}>
      <SkeletonBar className="h-8 w-3/5" />
      <SkeletonCard className="flex flex-col gap-3 p-3.5">
        <span className="flex items-center justify-between">
          <SkeletonBar className="h-3.5 w-1/2" />
          <SkeletonBar className="h-5 w-16 rounded-full" />
        </span>
        <SkeletonLanes count={3} rowClassName="h-10" />
      </SkeletonCard>
      <div className="grid grid-cols-2 gap-2.5">
        <SkeletonCard className="h-24" />
        <SkeletonCard className="h-24" />
      </div>
      <span aria-hidden className="skeleton-sweep block h-[52px] rounded-xl bg-game-action/40" />
    </PageSkeleton>
  );
}
