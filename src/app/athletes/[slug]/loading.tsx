import {
  SkeletonBar,
  SkeletonBib,
  SkeletonCard,
  SkeletonLanes,
} from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** An athlete while it loads (#1856): the identity, the figures, then the results. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.athlete}>
      <div className="flex items-center gap-3">
        <SkeletonBib className="h-16 w-14" />
        <div className="flex flex-1 flex-col gap-2">
          <SkeletonBar className="h-5 w-40" />
          <SkeletonBar className="w-24" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }, (_, i) => (
          <SkeletonCard key={i} className="h-20" />
        ))}
      </div>
      <SkeletonLanes count={4} rowClassName="h-14" withPill />
    </PageSkeleton>
  );
}
