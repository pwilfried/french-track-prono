import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import type { ReplacementNumbers } from "@/application/manager-replacement";
import type { Bib as BibValue } from "@/domain/bib";

const text = messages.manager.replace;

type Side = { name: string; bib: BibValue };

/**
 * The handing over of a Manager team (#1984): the bib of the player who goes, the baton, the bib
 * of the one who takes it, on the track. The baton is a decor (`aria-hidden`); the names say who.
 */
export function RelayHandover({ from, to }: { from: Side; to: Side }) {
  return (
    <div
      role="group"
      aria-label={text.batonLabel}
      className="-mx-4 flex items-center justify-between gap-2 border-y-4 border-double border-white/60 bg-game-tartan px-6 py-3 text-white"
    >
      <Runner side={from} />
      <span
        aria-hidden="true"
        className="h-3 w-16 shrink-0 -rotate-12 rounded-full bg-game-gold shadow-[0_2px_0_rgb(0_0_0/0.25)]"
      />
      <Runner side={to} />
    </div>
  );
}

function Runner({ side }: { side: Side }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <Bib number={String(side.bib.number)} band={side.bib.color} />
      <span className="max-w-full break-words text-sm font-bold">{side.name}</span>
    </span>
  );
}

/** The numbers of a team about to change hands: never its athletes nor its lineup. */
export function ReplacementNumbersList({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="flex flex-col rounded-card bg-game-card px-4 ring-1 ring-game-line">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex min-h-12 items-center justify-between gap-3 border-b border-game-line py-2 last:border-b-0"
        >
          <dt className="text-game-ink-soft">{row.label}</dt>
          <dd className="text-right font-bold tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The rows of the numbers: « Ta place » for the player who goes, « Place » for anyone else. */
export function replacementRows(numbers: ReplacementNumbers, own: boolean) {
  return [
    { label: own ? text.yourPlace : text.place, value: text.rank(numbers.rank, numbers.members) },
    { label: own ? text.yourPoints : text.points, value: text.pts(numbers.points) },
    { label: own ? text.yourTeam : text.team, value: text.athletes(numbers.athletes) },
    { label: text.roundsLeft, value: text.rounds(numbers.roundsLeft, numbers.roundsTotal) },
  ];
}

/** Whole hours left to answer an invitation, 1 at least while it stands. */
export function hoursLeft(expiresAt: string, now: Date): number {
  return Math.max(1, Math.ceil((Date.parse(expiresAt) - now.getTime()) / 3_600_000));
}
