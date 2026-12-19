import { SkeletonLanes, SkeletonTabs } from "@/components/shell/game-skeleton";
import { CompetitionButtonSkeleton } from "@/components/events/competition-button";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/**
 * The list of competitions, in a route group so that this skeleton does not wrap /competitions/[slug]:
 * a tap from another page shows the skeleton of the top new segment (#1856).
 */
export default function Loading() {
  return (
    <PageSkeleton label={messages.events.loading}>
      <CompetitionButtonSkeleton />
      <SkeletonTabs count={4} />
      <SkeletonLanes count={5} rowClassName="h-16" withPill />
    </PageSkeleton>
  );
}
