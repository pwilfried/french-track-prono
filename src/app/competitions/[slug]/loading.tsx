import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** A competition while it loads (#1856): its head, then its events. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.competition}>
      <SkeletonBlock className="h-20" />
      <SkeletonBlock className="h-11" />
      {Array.from({ length: 4 }, (_, i) => (
        <SkeletonBlock key={i} className="h-16" />
      ))}
    </PageSkeleton>
  );
}
