import type { StandingRow } from "@/domain/manager-championship";
import type { ManagerParticipant } from "@/application/manager-leagues";
import { Bib } from "@/components/game/bib";
import { cn } from "@/lib/utils";

import { messages } from "../messages.fr";

const { columns, columnLabels, me } = messages.managerChampionship;

type Row = StandingRow & { participant: ManagerParticipant; mine: boolean; champion?: boolean };

/** The rank in the medal of the podium, white after it. */
const RANK_INK = ["text-game-medal-gold", "text-game-medal-silver", "text-game-medal-bronze"];

/**
 * The standings of a Manager championship (#433, #1485), live or frozen at the end of the season
 * (#434), drawn as a race: lanes on the tartan, white lines between them, the rank in the podium
 * medals and the points on a bib, gold for the player. The difference column shows during the
 * season only. It stays a real table, so a screen reader reads rank, player and figures.
 */
export function StandingsTable({
  rows,
  caption,
  difference = false,
}: {
  rows: readonly Row[];
  caption: string;
  difference?: boolean;
}) {
  const figures = difference
    ? (["wins", "draws", "losses", "difference"] as const)
    : (["wins", "draws", "losses"] as const);
  return (
    <table className="w-full border-collapse bg-game-tartan text-sm text-white">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-xs font-bold text-white/85">
          <th scope="col" className="w-10 px-2 py-2 text-center">
            <abbr title={columns.rank} className="no-underline">
              #
            </abbr>
          </th>
          <th scope="col" className="px-1 py-2 text-left">
            {columns.player}
          </th>
          {figures.map((c) => (
            <th key={c} scope="col" className="px-1 py-2 text-right">
              <abbr title={columnLabels[c]} className="no-underline">
                {columns[c]}
              </abbr>
            </th>
          ))}
          <th scope="col" className="w-16 px-2 py-2 text-right">
            <abbr title={columnLabels.points} className="no-underline">
              {columns.points}
            </abbr>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr
            key={r.userId}
            aria-current={r.mine ? "true" : undefined}
            className={cn("border-t border-white/70", r.mine && "bg-game-night/35")}
          >
            <td
              className={cn(
                "px-2 py-3 text-center font-game text-2xl leading-none font-black tabular-nums",
                RANK_INK[i] ?? "text-white/85",
              )}
            >
              {r.rank}
            </td>
            <th scope="row" className="py-3 pr-1 text-left">
              <span className="flex min-w-0 items-center gap-2">
                <Bib
                  number={String(r.participant.bib.number)}
                  band={r.participant.bib.color}
                  size="sm"
                />
                <span
                  className={cn("min-w-0 break-words", r.mine ? "font-extrabold" : "font-semibold")}
                >
                  {r.participant.pseudo}
                  {r.mine && <span className="font-normal"> ({me})</span>}
                  {r.champion && (
                    <span className="ml-1 text-xs font-bold text-game-gold">
                      {messages.managerSeasonEnd.championBadge}
                    </span>
                  )}
                </span>
              </span>
            </th>
            {figures.map((c) => (
              <td key={c} className="px-1 py-3 text-right font-game text-base tabular-nums">
                {c === "difference" ? messages.managerChampionship.difference(r.difference) : r[c]}
              </td>
            ))}
            <td className="px-2 py-3 text-right">
              <span
                className={cn(
                  "inline-flex h-9 min-w-11 items-center justify-center rounded px-1.5 font-game text-[22px] leading-none font-black text-game-night tabular-nums shadow-[0_2px_0_rgb(0_0_0/0.25)]",
                  r.mine ? "bg-game-gold" : "bg-white",
                )}
              >
                {r.points}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
