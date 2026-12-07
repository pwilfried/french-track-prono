import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

export default function Loading() {
  return (
    <PageSkeleton label={messages.myPredictions.loading}>
      <SkeletonBlock className="h-12 rounded-full" />
      <SkeletonBlock className="h-8 w-40" />
      <SkeletonBlock className="h-11 rounded-full" />
      {Array.from({ length: 3 }, (_, i) => (
        <SkeletonBlock key={i} className="h-32" />
      ))}
    </PageSkeleton>
  );
}
