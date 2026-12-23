import { SkeletonBar, SkeletonCard } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";

import { messages } from "../../messages.fr";

/** « Mes PB » while it loads: the title, then a card per family. */
export default function Loading() {
  return (
    <PageSkeleton label={messages.loading.personalBests}>
      <SkeletonBar className="h-8 w-1/3" />
      <SkeletonBar className="w-4/5" />
      {Array.from({ length: 3 }, (_, i) => (
        <SkeletonCard key={i} className="h-40" />
      ))}
    </PageSkeleton>
  );
}
