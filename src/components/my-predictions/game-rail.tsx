import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { segmentSurface, segmentedTrack } from "@/components/ui/view-tabs";
import { cn } from "@/lib/utils";

const text = messages.myPredictions;

export type GameView = "competitions" | "mine" | "athletes";

/**
 * The rail at the top of the « Compétitions » tab (#1347, #1345): « Compétitions, Mes pronos,
 * Athlètes », the finals to predict within 24 hours counted in a red dot on « Mes pronos »
 * (#1445). Plain links, so the pages stay server components; the bottom bar keeps
 * « Compétitions » active on the three.
 * `game` draws it on the night of the game direction (« Mes pronos »).
 */
export function GameRail({
  selected,
  toDo,
  competitionsHref = "/competitions",
  game = false,
}: {
  selected: GameView;
  /** The finals to predict within 24 hours; null when unknown (no dot). */
  toDo: number | null;
  competitionsHref?: string;
  game?: boolean;
}) {
  const views: { id: GameView; href: string; label: string }[] = [
    { id: "competitions", href: competitionsHref, label: text.rail.competitions },
    { id: "mine", href: "/mes-pronos", label: text.rail.mine },
    { id: "athletes", href: "/athletes", label: text.rail.athletes },
  ];
  return (
    <nav aria-label={text.railLabel}>
      <ul
        className={cn(
          game ? "grid gap-1 rounded-xl bg-game-card p-1" : segmentedTrack,
          "grid-cols-3",
        )}
      >
        {views.map((view) => {
          const active = view.id === selected;
          return (
            <li key={view.id}>
              <Link
                href={view.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-sm",
                  game
                    ? cn(
                        "rounded-lg",
                        active ? "bg-game-tab text-game-tab-ink" : "text-game-ink-soft",
                      )
                    : cn("rounded-full", segmentSurface(active)),
                  active ? "font-bold" : "font-semibold",
                )}
              >
                {view.label}
                {view.id === "mine" && toDo !== null && toDo > 0 && (
                  <span
                    className={cn(
                      "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums",
                      game
                        ? "bg-game-action font-game text-sm text-white"
                        : "bg-primary font-mono text-primary-foreground",
                    )}
                  >
                    <span aria-hidden="true">{toDo}</span>
                    <span className="sr-only">{text.toDoCount(toDo)}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
