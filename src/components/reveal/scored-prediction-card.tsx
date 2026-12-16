import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import {
  Bars,
  Bolt,
  Check,
  ChevronDown,
  Cross,
  Laurel,
  Star,
  Stopwatch,
  Swap,
  Target,
} from "@/components/game/icons";
import { MedalDot } from "@/components/game/medal-dot";
import type { Bib as BibValue } from "@/domain/bib";
import type { BreakdownLine } from "@/domain/event-result";
import type { SlotOutcome } from "@/domain/podium";
import { cn } from "@/lib/utils";

/** The detail of a score, its labels written: a line per reason, the joker, the total. */
export type ScoredDetail = {
  lines: { kind: BreakdownLine["kind"]; label: string; points: number }[];
  subtotal: number;
  joker: { label: string; points: number } | null;
  /** A sabotage on the player in the league (#1262): the points it took off. */
  sabotaged?: { label: string; points: number } | null;
  total: number;
};

const text = messages.breakdown;

export const OUTCOME_STYLE: Record<SlotOutcome, string> = {
  exact: "bg-game-inset text-game-win-text ring-1 ring-game-win-text",
  on_podium: "bg-game-inset text-game-gold-text ring-1 ring-game-gold-stroke",
  off: "bg-game-inset text-game-ink-muted ring-1 ring-game-edge",
};

const OUTCOME_ICON = { exact: Check, on_podium: Swap, off: Cross } as const;

/** The line drawing before each line of the detail of the points (#1725). */
const LINE_ICON: Record<BreakdownLine["kind"], typeof Check> = {
  exact: Laurel,
  on_podium: Swap,
  perfect_podium: Target,
  flair: Star,
  odds: Bars,
  mark: Stopwatch,
};

function LineIcon({ kind }: { kind: BreakdownLine["kind"] }) {
  const Icon = LINE_ICON[kind];
  return <Icon className="shrink-0 text-game-gold-text" />;
}

export function OutcomeIcon({ outcome }: { outcome: SlotOutcome }) {
  const Icon = OUTCOME_ICON[outcome];
  return <Icon className="inline size-4 align-text-bottom" />;
}

/**
 * A member's revealed prediction once the result is in (#1155): rank, pseudo, joker, the three
 * picks marked against the official podium and the points; tapping it unfolds the detail of the
 * points. The cards of one list share `group`: one open at a time, mine open first.
 */
export function ScoredPredictionCard({
  rank,
  pseudo,
  bib,
  mine,
  joker,
  picks,
  detail,
  group,
  children,
}: {
  /** Null while the points are not computed. */
  rank: number | null;
  pseudo: string;
  bib: BibValue;
  mine: boolean;
  /** The league joker played, named with its emoji. */
  joker?: string | null;
  picks: { slot: 1 | 2 | 3; name: string; outcome: SlotOutcome }[];
  detail: ScoredDetail | null;
  group: string;
  children?: React.ReactNode;
}) {
  const name = mine ? messages.reveal.me : pseudo;
  const header = (
    <>
      <div className="flex min-w-0 items-center gap-2.5 font-bold">
        {rank === null ? (
          <span className="size-8 shrink-0" />
        ) : (
          <>
            <MedalDot rank={rank} />
            <span className="sr-only">{text.rank(rank)}</span>
          </>
        )}
        <Bib number={String(bib.number)} band={bib.color} size="sm" tone={mine ? "me" : "plain"} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {joker && (
          <span className="shrink-0 rounded-full bg-game-cream px-2 py-0.5 text-xs font-extrabold text-game-night ring-1 ring-game-chip-line">
            {joker}
          </span>
        )}
        {detail && (
          <span className="shrink-0 text-right">
            <span className="block font-game text-xl leading-none font-black text-game-win-text tabular-nums">
              {text.points(detail.total)}
            </span>
            <span className="mt-1 flex items-center justify-end gap-0.5 text-xs font-semibold text-game-ink-muted">
              {text.open}
              <ChevronDown className="group-open:rotate-180" />
            </span>
          </span>
        )}
      </div>
      <ol className="flex flex-wrap gap-1.5">
        {picks.map((pick) => (
          <li
            key={pick.slot}
            className={cn(
              "min-w-0 max-w-full rounded-full px-2.5 py-1 text-sm font-semibold [overflow-wrap:anywhere]",
              OUTCOME_STYLE[pick.outcome],
            )}
          >
            <span className="font-game font-black">{pick.slot}.</span> {pick.name}{" "}
            <OutcomeIcon outcome={pick.outcome} />
            <span className="sr-only">{text.outcomeLabel[pick.outcome]}</span>
          </li>
        ))}
      </ol>
    </>
  );
  return (
    <li
      aria-current={mine ? "true" : undefined}
      className={cn(
        "flex flex-col gap-2 rounded-card border bg-game-card p-3.5 text-game-ink",
        mine ? "border-2 border-game-medal-gold-ink" : "border-game-edge",
      )}
    >
      {detail ? (
        <details name={group} open={mine} className="group">
          <summary
            aria-label={text.label(name)}
            className="flex min-h-11 cursor-pointer list-none flex-col gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold-stroke [&::-webkit-details-marker]:hidden"
          >
            {header}
          </summary>
          <dl className="mt-3 flex flex-col gap-1 border-t border-game-edge pt-2 text-sm">
            {detail.lines.length === 0 && (
              <div className="flex justify-between gap-3 text-game-ink-muted">
                <dt>{text.none}</dt>
                <dd className="font-mono">{text.points(0)}</dd>
              </div>
            )}
            {detail.lines.map((line) => (
              <div key={line.label} className="flex justify-between gap-3">
                <dt className="flex min-w-0 items-center gap-1.5">
                  <LineIcon kind={line.kind} />
                  {line.label}
                </dt>
                <dd className="shrink-0 font-mono tabular-nums">{text.points(line.points)}</dd>
              </div>
            ))}
            {(detail.joker || detail.sabotaged) && (
              <div className="flex justify-between gap-3 border-t border-game-edge pt-1 text-game-ink-muted">
                <dt>{text.subtotal}</dt>
                <dd className="shrink-0 font-mono tabular-nums">{text.points(detail.subtotal)}</dd>
              </div>
            )}
            {[detail.joker, detail.sabotaged].map(
              (effect) =>
                effect && (
                  <div key={effect.label} className="flex justify-between gap-3">
                    <dt className="flex min-w-0 items-center gap-1.5">
                      <Bolt aria-hidden="true" className="shrink-0" />
                      {effect.label}
                    </dt>
                    <dd className="shrink-0 font-mono tabular-nums">
                      {text.signed(effect.points)}
                    </dd>
                  </div>
                ),
            )}
            <div className="flex justify-between gap-3 border-t border-game-edge pt-1 font-bold">
              <dt>{text.total}</dt>
              <dd className="shrink-0 font-mono tabular-nums">{text.points(detail.total)}</dd>
            </div>
          </dl>
        </details>
      ) : (
        <div className="flex flex-col gap-2">
          {header}
          <p className="text-sm text-game-ink-muted">{text.pending}</p>
        </div>
      )}
      {children}
    </li>
  );
}

/** A member of the league without a prediction on the event: at the bottom, no detail. */
export function NoPredictionCard({
  pseudo,
  bib,
  mine,
}: {
  pseudo: string;
  bib: BibValue;
  mine: boolean;
}) {
  return (
    <li className="flex min-h-13 items-center gap-2.5 rounded-card border-2 border-dashed border-game-edge-strong bg-game-inset p-3.5 text-game-ink-muted">
      <span className="size-8 shrink-0" />
      <Bib number={String(bib.number)} band={bib.color} size="sm" />
      <span className="min-w-0 flex-1 truncate font-bold">
        {mine ? messages.reveal.me : pseudo}
      </span>
      <span className="shrink-0 text-sm">{messages.leagueResult.noPrediction}</span>
    </li>
  );
}
