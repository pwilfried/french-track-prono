import { PageSkeleton, SkeletonBlock } from "@/components/shell/page-skeleton";

import { messages } from "../../../messages.fr";

/** The Manager classement page while it loads (#1856): its head, then lanes. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.managerList}>
      <SkeletonBlock className="h-11" />
      {Array.from({ length: 7 }, (_, i) => (
        <SkeletonBlock key={i} className="h-12" />
      ))}
    </PageSkeleton>
  );
}
