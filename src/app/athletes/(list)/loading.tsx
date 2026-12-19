import { SkeletonBar, SkeletonLanes } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

// In the (list) group so it does not wrap /athletes/[slug]: a loading boundary streams the
// page, and an unknown athlete would then answer 200 instead of 404.
export default function Loading() {
  return (
    <PageSkeleton label={messages.athletes.loading}>
      <SkeletonBar className="h-8 w-1/2" />
      <SkeletonLanes count={6} rowClassName="h-16" />
    </PageSkeleton>
  );
}
