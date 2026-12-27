import Link from "next/link";

import { cn } from "@/lib/utils";

import { TabPending } from "./tab-pending";

/**
 * The track of every segmented control: the views, the filters and the scopes of a sheet (#708).
 * Game direction (#1473): a 12 px rounded track on the card blue at night, on the soft brand blue
 * in the light theme. Contrasts checked in `segmented-contrast.test.ts`.
 */
export const segmentedTrack = "grid gap-1 rounded-xl bg-brand-soft p-1 dark:bg-game-card";

/**
 * Surface of one segment (#708, #1473): the selected one is filled (night in the light theme,
 * white at night, as on the game boards), the others are soft ink. Callers add their own weight,
 * size and height; the shape is set here, so a caller's `rounded-full` gives way (`cn` merges).
 */
export const segmentSurface = (selected: boolean) =>
  cn(
    "rounded-lg",
    selected
      ? "bg-game-night text-game-lane dark:bg-game-lane dark:text-game-night"
      : "text-brand-ink dark:text-game-ink-soft",
  );

/** One view of a `ViewTabs`; `badge` is the optional red count (« Pronos 2 »). */
export type ViewTab = {
  id: string;
  label: string;
  href: string;
  /** The count in a red dot, and what a screen reader says instead (« 2 à faire »). */
  badge?: { count: number; srLabel: string };
  /** A plain figure after the label, in Barlow Condensed (« Mes ligues 6 »). */
  count?: number;
};

/**
 * The segmented view switch (#551, #708, #1473): « Ma ligue / Ce soir / Général » on the
 * rankings tab, « Mes ligues / Découvrir » on the leagues tab, the games of the back-office.
 * Each view is a link (it lives in the URL); the selected one is filled and bold, so it reads
 * without colour. A view may carry a red count, read aloud by its `srLabel`. The panel it
 * controls carries `id={panelId}` and `aria-labelledby={`${idPrefix}-${selected}`}` (see
 * `tabPanelProps`). A single view is no choice: nothing shows (#939).
 */
export function ViewTabs({
  label,
  tabs,
  selected,
  idPrefix,
  panelId,
  tone = "theme",
  fit = false,
  pendingLabel,
}: {
  label: string;
  tabs: readonly ViewTab[];
  selected: string;
  idPrefix: string;
  panelId: string;
  /** « game »: the game direction (#1447, #1546), its track and chosen view following the theme. */
  tone?: "theme" | "game";
  /**
   * Column width follows the text and a name is never cut (#2308): tighter padding, a slightly
   * smaller font. For a handful of short names that must read whole at 320 px.
   */
  fit?: boolean;
  /**
   * For pages without a `loading.tsx` (the back-office answers 404 to anyone else, which a streamed
   * page cannot): the tab tapped shows a ring until its page is there, and says this text (#2653).
   */
  pendingLabel?: string;
}) {
  if (tabs.length < 2) return null;
  const game = tone === "game";
  return (
    <div
      role="tablist"
      aria-label={label}
      className={game ? "grid gap-1 rounded-2xl bg-game-track p-1" : segmentedTrack}
      style={{
        gridTemplateColumns: `repeat(${tabs.length}, ${fit ? "minmax(max-content, 1fr)" : "minmax(0, 1fr)"})`,
      }}
    >
      {tabs.map((t) => {
        const active = t.id === selected;
        return (
          <Link
            key={t.id}
            href={t.href}
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            id={`${idPrefix}-${t.id}`}
            className={cn(
              "relative inline-flex min-h-11 min-w-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2",
              game
                ? cn(
                    "rounded-xl focus-visible:ring-game-gold",
                    active ? "bg-game-tab text-game-tab-ink shadow-sm" : "text-game-track-ink",
                  )
                : cn("focus-visible:ring-ring", segmentSurface(active)),
              fit ? "gap-1 px-1 text-[13px]" : "gap-1.5 px-2 text-sm",
              active ? "font-bold" : "font-semibold",
            )}
          >
            <span className={fit ? "whitespace-nowrap" : "truncate"}>{t.label}</span>{" "}
            {t.count !== undefined && (
              <span className="font-game text-[17px] leading-none font-extrabold tabular-nums">
                {t.count}
              </span>
            )}
            {t.badge && t.badge.count > 0 && <CountDot {...t.badge} />}
            {pendingLabel && <TabPending label={pendingLabel} />}
          </Link>
        );
      })}
    </div>
  );
}

/** The red count of a view: the figure in Barlow Condensed, the words for screen readers. */
function CountDot({ count, srLabel }: { count: number; srLabel: string }) {
  return (
    <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-game-action px-1.5 font-game text-sm font-bold tabular-nums leading-5 text-white">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{srLabel}</span>
    </span>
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
