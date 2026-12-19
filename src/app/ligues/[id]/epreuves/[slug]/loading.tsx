import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../../../../messages.fr";

/** A league event while it loads (#1856): its title, the podium, then the lanes. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.leagueEvent}>
      <SkeletonBlock className="h-4 w-28" />
      <SkeletonBlock className="h-16" />
      <div className="grid grid-cols-3 items-end gap-2">
        <SkeletonBlock className="h-28" />
        <SkeletonBlock className="h-36" />
        <SkeletonBlock className="h-24" />
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <SkeletonBlock key={i} className="h-14" />
      ))}
    </PageSkeleton>
  );
}
