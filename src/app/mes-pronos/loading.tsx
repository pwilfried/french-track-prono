import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../messages.fr";

export default function Loading() {
  return (
    <PageSkeleton label={messages.myPredictions.loading}>
      <SkeletonBlock className="h-12 rounded-xl" />
      <SkeletonBlock className="h-11 w-64 rounded-full" />
      <SkeletonBlock className="h-96 rounded-[22px]" />
      <SkeletonBlock className="h-14" />
    </PageSkeleton>
  );
}
