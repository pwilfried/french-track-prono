import { SkeletonBar, SkeletonBib, SkeletonCard } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** The profile while it loads (#1855): a big bib, three season figures, a case of dotted badges. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.profile}>
      <div className="flex items-center gap-3">
        <SkeletonBib className="h-16 w-20 rounded-lg" />
        <span className="flex flex-1 flex-col gap-2">
          <SkeletonBar className="h-6 w-2/3" />
          <SkeletonBar className="w-2/5" />
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }, (_, i) => (
          <SkeletonCard key={i} className="h-20" />
        ))}
      </div>
      <div aria-hidden className="grid grid-cols-4 gap-3 rounded-[18px] p-3 ring-1 ring-game-edge">
        {Array.from({ length: 8 }, (_, i) => (
          <span
            key={i}
            className="skeleton-sweep aspect-square rounded-full border-2 border-dashed border-game-edge-strong"
          />
        ))}
      </div>
    </PageSkeleton>
  );
}
