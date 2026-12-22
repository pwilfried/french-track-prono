import { SkeletonLanes, SkeletonTabs } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../../messages.fr";

/** The Manager classement page while it loads (#1856): its head, then lanes. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.managerList}>
      <SkeletonTabs count={3} />
      <SkeletonLanes count={7} rowClassName="h-14" withPill />
    </PageSkeleton>
  );
}
