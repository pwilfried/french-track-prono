import type { StandingRow } from "@/domain/manager-championship";
import type { SeasonPlayer } from "@/application/manager-leagues";
import { cn } from "@/lib/utils";
import { playerName } from "@/components/manager/player-name";

import { messages } from "../messages.fr";

const { columns, columnLabels, me } = messages.managerChampionship;
const { record } = messages.managerHome;

type Row = StandingRow & { participant: SeasonPlayer; mine: boolean; champion?: boolean };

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
  // The bib runs along its lane: the leader's bib reaches the finish line.
  const best = Math.max(1, ...rows.map((r) => r.points));
  return (
    <div className="relative bg-game-tartan">
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-[22px] w-1.5 bg-[repeating-linear-gradient(#fff_0_6px,#111214_6px_12px)]"
      />
      <table className="relative w-full table-fixed border-collapse text-sm text-white">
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
            {difference && (
              <th scope="col" className="w-12 px-1 py-2 text-right">
                <abbr title={columnLabels.difference} className="no-underline">
                  {columns.difference}
                </abbr>
              </th>
            )}
            <th scope="col" className="w-[132px] px-2 py-2 text-right">
              <abbr title={columnLabels.points} className="no-underline">
                {columns.points}
              </abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const share = Math.round((r.points / best) * 100);
            return (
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
                <th scope="row" className="py-2 pr-1 text-left">
                  <span className="flex min-w-0 flex-col">
                    <span
                      className={cn(
                        "min-w-0 leading-tight break-words",
                        r.mine ? "font-extrabold" : "font-semibold",
                      )}
                    >
                      {playerName(r.participant)}
                      {r.mine && <span className="font-normal"> ({me})</span>}
                      {r.champion && (
                        <span className="ml-1 text-xs font-bold text-game-gold">
                          {messages.managerSeasonEnd.championBadge}
                        </span>
                      )}
                    </span>
                    <span className="font-game text-sm font-normal text-white/85 tabular-nums">
                      {record(r.wins, r.draws, r.losses)}
                    </span>
                  </span>
                </th>
                {difference && (
                  <td className="px-1 py-3 text-right font-game text-base tabular-nums">
                    {messages.managerChampionship.difference(r.difference)}
                  </td>
                )}
                <td className="py-3 pr-[30px] pl-2">
                  <div className="relative h-9">
                    <span
                      style={{ left: `${share}%`, transform: `translateX(-${share}%)` }}
                      className={cn(
                        "absolute top-0 inline-flex h-9 min-w-11 items-center justify-center rounded px-1.5 font-game text-[22px] leading-none font-black tabular-nums shadow-[0_2px_0_rgb(0_0_0/0.25)]",
                        r.mine
                          ? "bg-game-night text-white ring-2 ring-game-gold"
                          : i < 3
                            ? "bg-game-gold text-game-night"
                            : "bg-white text-game-night",
                      )}
                    >
                      {r.points}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
