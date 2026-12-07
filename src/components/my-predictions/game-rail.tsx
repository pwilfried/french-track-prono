import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { segmentSurface, segmentedTrack } from "@/components/ui/view-tabs";
import { cn } from "@/lib/utils";

const text = messages.myPredictions;

export type GameView = "competitions" | "mine";

/**
 * The rail at the top of the « Compétitions » tab (#1347): « 🏟️ Compétitions · 🎯 Mes pronos »,
 * the finals to predict counted in a red dot on « Mes pronos ». Plain links, so the pages stay
 * server components; the bottom bar keeps « Compétitions » active on both.
 */
export function GameRail({
  selected,
  toDo,
  competitionsHref = "/competitions",
}: {
  selected: GameView;
  /** The finals to predict; null when unknown (no dot). */
  toDo: number | null;
  competitionsHref?: string;
}) {
  const views: { id: GameView; href: string; label: string }[] = [
    { id: "competitions", href: competitionsHref, label: text.rail.competitions },
    { id: "mine", href: "/mes-pronos", label: text.rail.mine },
  ];
  return (
    <nav aria-label={text.railLabel}>
      <ul className={cn(segmentedTrack, "grid-cols-2")}>
        {views.map((view) => {
          const active = view.id === selected;
          return (
            <li key={view.id}>
              <Link
                href={view.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-sm",
                  segmentSurface(active),
                  active ? "font-bold" : "font-semibold",
                )}
              >
                {view.label}
                {view.id === "mine" && toDo !== null && toDo > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-mono text-xs font-bold tabular-nums text-primary-foreground">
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
