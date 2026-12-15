import { messages } from "@/app/messages.fr";
import { ChevronRight } from "@/components/game/icons";
import { cn } from "@/lib/utils";

import { VenueChip } from "./venue-chip";
import type { SheetCompetition } from "./competition-sheet";

const text = messages.competitions;
const day = (date: string) => String(Number(date.slice(8, 10)));
const month = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" });

/**
 * The head of the « Compétitions » tab (#659, #1614): the competition shown as a card, with its
 * first day on a tile, its name as the page title in Barlow Condensed capitals, its city, dates
 * and number of events, and « Changer », which opens the sheet to choose another one. Without
 * `onChange` it is a plain card (no choice).
 */
export function CompetitionButton({
  competition,
  onChange,
  expanded = false,
}: {
  competition: SheetCompetition;
  onChange?: () => void;
  expanded?: boolean;
}) {
  const details = text.detailsLine(
    competition.city,
    competition.startsOn,
    competition.endsOn,
    competition.finals,
  );
  const frame =
    "relative flex w-full items-center gap-3.5 rounded-[18px] bg-game-card p-3 text-game-ink shadow-[inset_0_0_0_1px_var(--game-edge)]";
  return (
    <div className={cn(frame)}>
      <span
        aria-hidden="true"
        className="flex h-[60px] w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-game-inset leading-none"
      >
        <span className="font-game text-[28px] font-black">{day(competition.startsOn)}</span>
        <span className="mt-0.5 text-xs text-game-ink-soft">{month(competition.startsOn)}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-xs text-game-ink-soft">{text.label}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          <h1 className="font-game text-[22px] font-black uppercase leading-none [overflow-wrap:anywhere]">
            {competition.name}
          </h1>
          <VenueChip venue={competition.venue} />
        </span>
        <span className="text-[13px] text-game-ink-soft">{details}</span>
      </span>
      {onChange && (
        <button
          type="button"
          onClick={onChange}
          aria-haspopup="dialog"
          aria-expanded={expanded}
          aria-label={text.changeLabel(competition.name)}
          className="inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-full text-sm font-bold text-game-gold-text after:absolute after:inset-0 after:rounded-[18px] after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-game-gold"
        >
          {text.change}
          <ChevronRight className="size-4" />
        </button>
      )}
    </div>
  );
}

/** The head card while the page loads. */
export function CompetitionButtonSkeleton() {
  return (
    <span
      aria-hidden="true"
      className="block h-[84px] animate-pulse rounded-[18px] bg-game-card motion-reduce:animate-none"
    />
  );
}
