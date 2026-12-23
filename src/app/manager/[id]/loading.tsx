import { SkeletonBib, SkeletonCard, SkeletonTabs } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/**
 * A Manager league while it loads (#1856): the head, the stadium with six shirts, two buttons.
 * Its team, line-up, mercato, round and ranking pages show it until their own skeleton.
 */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.managerTeam}>
      <SkeletonCard className="h-16" />
      <SkeletonCard className="grid grid-cols-3 gap-3 p-4">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonBib key={i} className="h-24 w-full" />
        ))}
      </SkeletonCard>
      <SkeletonTabs count={2} />
    </PageSkeleton>
  );
}
