import { SkeletonCard, SkeletonLanes } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** Mes points while it loads (#1856): the total, then the events that scored. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.myPoints}>
      <SkeletonCard className="h-24" />
      <SkeletonLanes count={5} rowClassName="h-14" withPill />
    </PageSkeleton>
  );
}
