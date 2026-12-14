import type { ReactNode } from "react";

import type { Step } from "@/domain/admin-evenings";
import { cn } from "@/lib/utils";

const NUMBERS = ["①", "②", "③", "④", "⑤"];

/** Green: done; red: missing; grey: not yet, or does not apply. */
const edge: Record<Step, string> = {
  done: "border-l-success",
  missing: "border-l-primary",
  later: "border-l-border",
  none: "border-l-border",
};
const statusTone: Record<Step, string> = {
  done: "text-success-text",
  missing: "text-accent-text",
  later: "text-muted-foreground",
  none: "text-muted-foreground",
};

/**
 * One step of an event in the back-office (#1302): its number, its name and where it stands. A
 * `foldable` card opens on the spot (`open` on first display) and the step is done inside it;
 * otherwise its `children` always show. A step not reached yet is greyed.
 */
export function StepCard({
  id,
  number,
  title,
  step,
  status,
  open = false,
  foldable = false,
  children,
}: {
  id: string;
  /** From 1. */
  number: number;
  title: string;
  step: Step;
  status: string;
  open?: boolean;
  foldable?: boolean;
  children?: ReactNode;
}) {
  const head = (
    <>
      <span aria-hidden="true" className="text-xl font-extrabold leading-none">
        {NUMBERS[number - 1] ?? number}
      </span>
      <h2 className="min-w-0 flex-1 break-words font-display text-lg font-extrabold leading-tight">
        {title}
      </h2>
      <span className={cn("shrink-0 text-sm font-bold", statusTone[step])}>{status}</span>
    </>
  );
  const card = cn(
    "rounded-card border border-l-4 border-border bg-card",
    edge[step],
    (step === "later" || step === "none") && "bg-muted/60",
  );
  const body = children ? (
    <div className="flex flex-col gap-3 border-t border-border px-3.5 pb-3.5 pt-3">{children}</div>
  ) : null;
  if (!foldable || !children) {
    return (
      <section id={id} aria-label={title} className={card}>
        <div className="flex min-h-14 items-center gap-3 px-3.5 py-2">{head}</div>
        {body}
      </section>
    );
  }
  return (
    <details id={id} open={open} className={cn(card, "group")}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3.5 py-2 [&::-webkit-details-marker]:hidden">
        {head}
        <span
          aria-hidden="true"
          className="text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
        >
          ›
        </span>
      </summary>
      {body}
    </details>
  );
}
