import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** A league while it loads (#1856): title and button, the lanes, then the feed card. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.league}>
      <div className="flex items-center justify-between gap-3">
        <SkeletonBlock className="h-7 w-44" />
        <SkeletonBlock className="h-11 w-28" />
      </div>
      {Array.from({ length: 7 }, (_, i) => (
        <SkeletonBlock key={i} className="h-11" />
      ))}
      <SkeletonBlock className="h-24" />
    </PageSkeleton>
  );
}
