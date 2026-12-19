import {
  SkeletonBar,
  SkeletonCard,
  SkeletonLanes,
  SkeletonTabs,
} from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** My predictions while they load (#1855): the title, the tabs, then the lanes of events. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.myPredictions.loading}>
      <SkeletonBar className="h-8 w-1/2" />
      <SkeletonTabs count={3} />
      <SkeletonLanes count={6} rowClassName="h-16" withPill />
      <SkeletonCard className="h-14" />
    </PageSkeleton>
  );
}
