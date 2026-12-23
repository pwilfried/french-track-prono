import { SkeletonBar, SkeletonCard, SkeletonLanes } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** A league while it loads (#1856): title and button, the lanes, then the feed card. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.league}>
      <div className="flex items-center justify-between gap-3">
        <SkeletonBar className="h-5 w-44" />
        <SkeletonCard className="h-11 w-28" />
      </div>
      <SkeletonLanes count={7} rowClassName="h-12" withPill />
      <SkeletonCard className="h-24" />
    </PageSkeleton>
  );
}
