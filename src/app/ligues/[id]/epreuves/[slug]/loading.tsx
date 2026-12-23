import {
  SkeletonBar,
  SkeletonCard,
  SkeletonLanes,
  SkeletonPodium,
} from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../../../messages.fr";

/** A league event while it loads (#1856): its title, the podium, then the lanes. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.leagueEvent}>
      <SkeletonBar className="h-4 w-28" />
      <SkeletonCard className="h-16" />
      <SkeletonPodium />
      <SkeletonLanes count={4} rowClassName="h-14" withPill />
    </PageSkeleton>
  );
}
