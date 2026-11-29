"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.seasonHead;

/**
 * « Actualiser » (#1170): reads the page again on the server, no automatic update; disabled with
 * « Actualisation en cours… » meanwhile.
 */
export function RefreshButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
      className={cn(
        "inline-flex min-h-11 items-center justify-center rounded-full bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70",
        className,
      )}
    >
      {pending ? text.refreshing : text.refresh}
    </button>
  );
}
