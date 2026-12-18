import { messages } from "@/app/messages.fr";
import type { TeamBuild } from "@/domain/manager-build";
import { cn } from "@/lib/utils";
import { Check, ChevronDown } from "@/components/game/icons";

import { familyWords } from "./family-gap";
import { SexCounts } from "./team-build-card";

const text = messages.catalogue.bidsRecap;

/**
 * The bids of the round by family (#1088): athletes won and bids running against the minimum of
 * the family and of each sex (#1168), and the budget engaged.
 */
export function BidsRecap({
  build,
  engaged,
  budget,
}: {
  build: TeamBuild;
  engaged: number;
  budget: number;
}) {
  const over = engaged > budget;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold">{text.title}</h3>
      {build.bidding === 0 && build.families.every((f) => f.won === 0) && (
        <p className="text-sm text-muted-foreground">{text.none}</p>
      )}
      <ul className="grid grid-cols-2 gap-2">
        {build.families.map((f) => {
          const words = familyWords(f);
          return (
            <li
              key={f.family}
              aria-label={`${words.spoken}, ${text.won(f.won)}, ${text.bids(f.bidding)}`}
              className={cn(
                "flex min-h-11 flex-col justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold",
                f.done ? "bg-success-soft text-success-ink" : "bg-muted",
              )}
            >
              <span aria-hidden="true" className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 break-words">
                  {f.done && <Check className="mr-1 inline" />}
                  {words.name}
                </span>
                <span className="font-game tabular-nums">{words.total}</span>
              </span>
              <SexCounts sexes={words.sexes} />
              <span aria-hidden="true" className="font-normal text-muted-foreground">
                {text.won(f.won)}, {text.bids(f.bidding)}
              </span>
              {words.gap && (
                <span aria-hidden="true" className="break-words font-normal text-accent-text">
                  {words.gap}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p
        role={over ? "alert" : undefined}
        className={cn("text-sm font-semibold", over && "text-accent-text")}
      >
        {text.committed(engaged, budget)}
        {over && ` ${text.overBudget}`}
      </p>
    </div>
  );
}

/**
 * « Mes enchères par famille » kept on top of the catalogue during the mercato (#1168): a compact
 * bar stuck under the site header while scrolling, with the families to complete and the budget
 * engaged; touching it opens the recap in the flow, under the bar: it pushes the filters down
 * instead of covering them (#1277), and scrolls on its own past half the screen. No script.
 */
export function BidsRecapBar({
  build,
  engaged,
  budget,
}: {
  build: TeamBuild;
  engaged: number;
  budget: number;
}) {
  const todo = build.families.filter((f) => !f.done);
  const over = engaged > budget;
  return (
    <details className="group sticky top-[calc(4rem+env(safe-area-inset-top))] z-30 -mx-4 border-y border-border bg-background/95 backdrop-blur md:mx-0 md:rounded-card md:border-x">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-bold">
            {text.bar}, {text.barTodo(todo.length)}
          </span>
          {todo.length > 0 && (
            <span className="truncate text-xs text-muted-foreground">
              {todo.map((f) => familyWords(f).chip).join(", ")}
            </span>
          )}
        </span>
        <span
          className={cn(
            "shrink-0 font-game text-sm font-bold tabular-nums",
            over && "text-accent-text",
          )}
        >
          {text.engaged(engaged, budget)}
        </span>
        <span
          aria-hidden="true"
          className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        >
          <ChevronDown className="size-5" />
        </span>
      </summary>
      <div className="max-h-[50dvh] overflow-y-auto overscroll-contain border-t border-border p-4">
        <BidsRecap build={build} engaged={engaged} budget={budget} />
      </div>
    </details>
  );
}
