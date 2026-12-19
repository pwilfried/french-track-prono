import { SkeletonBar, SkeletonLanes, SkeletonPodium } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** An event while it loads (#824, #1855): its title, the empty podium, then the start list lanes. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.event}>
      <SkeletonBar className="w-2/5" />
      <SkeletonBar className="h-8 w-4/5" />
      <SkeletonPodium />
      <SkeletonLanes count={8} rowClassName="h-11" withBib={false} />
    </PageSkeleton>
  );
}
