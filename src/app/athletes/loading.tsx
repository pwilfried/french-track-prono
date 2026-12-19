import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

export default function Loading() {
  return (
    <PageSkeleton label={messages.athletes.loading}>
      <SkeletonBlock className="h-12" />
      <SkeletonBlock className="h-11" />
      {Array.from({ length: 6 }, (_, i) => (
        <SkeletonBlock key={i} className="h-20" />
      ))}
    </PageSkeleton>
  );
}
