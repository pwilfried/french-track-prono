"use client";

import { useLinkStatus } from "next/link";

/**
 * Inside the link of a tab (#2653): from the tap until the page is there, a ring turns in place
 * of the label of the tab tapped, which keeps its width, and `label` is added to its name.
 */
export function TabPending({ label }: { label: string }) {
  return useLinkStatus().pending ? <PendingRing label={label} /> : null;
}

/** What the tab shows while its page loads, on the colour of the track (`segmentedTrack`). */
export function PendingRing({ label }: { label: string }) {
  return (
    <span className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-brand-soft dark:bg-game-card">
      <span
        aria-hidden
        className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}
