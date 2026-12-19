import { SkeletonBar, SkeletonCard, SkeletonLanes } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** The community page while it loads: the tap on « Tout voir » shows at once. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.page}>
      <SkeletonBar className="h-8 w-1/2" />
      <SkeletonCard className="h-28" />
      <SkeletonLanes count={3} rowClassName="h-12" />
    </PageSkeleton>
  );
}
