import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

/** Mes points while it loads (#1856): the total, then the events that scored. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.myPoints}>
      <SkeletonBlock className="h-24" />
      {Array.from({ length: 5 }, (_, i) => (
        <SkeletonBlock key={i} className="h-14" />
      ))}
    </PageSkeleton>
  );
}
