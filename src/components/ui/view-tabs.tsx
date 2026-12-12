import Link from "next/link";

import { cn } from "@/lib/utils";

/** The track of every segmented control: the views, the filters and the scopes of a sheet. */
export const segmentedTrack = "grid gap-1 rounded-full bg-muted p-1";

/**
 * Surface of one segment (#708): the selected one is raised and outlined, so it reads in light
 * and dark mode alike; the others are muted. Size and weight stay with each control.
 */
export const segmentSurface = (selected: boolean) =>
  selected ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground";

/**
 * The segmented view switch (#551, #708): « Ma ligue / Ce soir / Général » on the rankings tab,
 * « Mes ligues / Découvrir » on the leagues tab. Each view is a link (it lives in the URL); the
 * selected one is raised, bold and outlined, so it reads without colour. The panel it controls
 * carries `id={panelId}` and `aria-labelledby={`${idPrefix}-${selected}`}` (see `tabPanelProps`).
 * A single view is no choice: nothing shows (#939).
 */
export function ViewTabs({
  label,
  tabs,
  selected,
  idPrefix,
  panelId,
  tone = "theme",
}: {
  label: string;
  /** `badge`: a red count after the label (« Pronos 2 », #1447), `badgeLabel` saying it in words. */
  tabs: readonly { id: string; label: string; href: string; badge?: number; badgeLabel?: string }[];
  selected: string;
  idPrefix: string;
  panelId: string;
  /** « game »: on the night of the game direction (#1447), the active view on white. */
  tone?: "theme" | "game";
}) {
  if (tabs.length < 2) return null;
  const game = tone === "game";
  return (
    <div
      role="tablist"
      aria-label={label}
      className={game ? "grid gap-1 rounded-2xl bg-game-card p-1" : segmentedTrack}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          role="tab"
          aria-selected={t.id === selected}
          aria-controls={panelId}
          id={`${idPrefix}-${t.id}`}
          className={cn(
            "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 px-2 text-sm focus-visible:outline-none focus-visible:ring-2",
            game
              ? cn(
                  "rounded-xl focus-visible:ring-game-gold",
                  t.id === selected ? "bg-white text-game-night shadow-sm" : "text-game-ink-soft",
                )
              : cn("rounded-full focus-visible:ring-ring", segmentSurface(t.id === selected)),
            t.id === selected ? "font-bold" : "font-medium",
          )}
        >
          <span className="truncate">{t.label}</span>
          {t.badge !== undefined && t.badge > 0 && (
            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-game-action px-1 text-xs font-bold text-white tabular-nums">
              <span aria-hidden>{t.badge}</span>
              {t.badgeLabel && <span className="sr-only">{t.badgeLabel}</span>}
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}

/** The props of the panel a `ViewTabs` controls: a plain region when the switch is hidden. */
export function tabPanelProps(
  tabCount: number,
  idPrefix: string,
  selected: string,
): { role?: "tabpanel"; "aria-labelledby"?: string } {
  return tabCount < 2 ? {} : { role: "tabpanel", "aria-labelledby": `${idPrefix}-${selected}` };
}
