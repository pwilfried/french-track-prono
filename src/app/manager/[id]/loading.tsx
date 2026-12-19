import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/**
 * A Manager league while it loads (#1856): the head, the stadium with six shirts, two buttons.
 * Its team, line-up, mercato, round and ranking pages show it until their own skeleton.
 */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.managerTeam}>
      <SkeletonBlock className="h-16" />
      <div className="grid grid-cols-3 gap-3 rounded-card bg-muted/40 p-4">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonBlock key={i} className="h-24" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SkeletonBlock className="h-11" />
        <SkeletonBlock className="h-11" />
      </div>
    </PageSkeleton>
  );
}
