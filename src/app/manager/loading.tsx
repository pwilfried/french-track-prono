import { SkeletonBar, SkeletonCard } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** The Manager while it loads (#824, #1855): its head, then its league cards with an empty kit. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.manager}>
      <SkeletonCard className="h-28" />
      {Array.from({ length: 3 }, (_, i) => (
        <SkeletonCard key={i} className="flex h-24 items-center gap-3 p-3.5">
          <span className="h-14 w-12 shrink-0 rounded-lg border-2 border-dashed border-game-edge-strong" />
          <span className="flex flex-1 flex-col gap-2">
            <SkeletonBar className="h-4 w-2/3" />
            <SkeletonBar className="w-1/2" />
          </span>
        </SkeletonCard>
      ))}
    </PageSkeleton>
  );
}
