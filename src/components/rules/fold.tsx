"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { ChevronDown } from "@/components/game/icons";

/**
 * A folded block of « Comment jouer » (#2104): a native `details`, so the browser's find and the
 * keyboard open it. A link to its id (`/regles#odds`) opens it too, on arrival and when the hash
 * changes on the page.
 */
export function RulesFold({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const openIfTargeted = () => {
      if (window.location.hash === `#${id}` && ref.current) {
        ref.current.open = true;
        ref.current.scrollIntoView({ block: "start" });
      }
    };
    openIfTargeted();
    window.addEventListener("hashchange", openIfTargeted);
    return () => window.removeEventListener("hashchange", openIfTargeted);
  }, [id]);

  return (
    <details ref={ref} id={id} className="group scroll-mt-4 border-b border-border last:border-b-0">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span className="flex flex-col">
          <span className="font-bold">{title}</span>
          <span className="text-sm text-muted-foreground">{hint}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4 leading-relaxed">{children}</div>
    </details>
  );
}
