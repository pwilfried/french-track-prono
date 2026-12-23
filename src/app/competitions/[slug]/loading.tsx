import { SkeletonCard, SkeletonLanes, SkeletonTabs } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** A competition while it loads (#1856): its head, then its events. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.competition}>
      <SkeletonCard className="h-20" />
      <SkeletonTabs count={3} />
      <SkeletonLanes count={4} rowClassName="h-16" withPill />
    </PageSkeleton>
  );
}
