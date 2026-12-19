import { SkeletonLanes, SkeletonTabs } from "@/components/shell/game-skeleton";
import { CompetitionButtonSkeleton } from "@/components/events/competition-button";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

export default function Loading() {
  return (
    <PageSkeleton label={messages.events.loading}>
      <CompetitionButtonSkeleton />
      <SkeletonTabs count={4} />
      <SkeletonLanes count={5} rowClassName="h-16" withPill />
    </PageSkeleton>
  );
}
