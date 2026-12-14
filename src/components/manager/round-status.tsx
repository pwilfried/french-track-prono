import { messages } from "@/app/messages.fr";
import type { RoundPlayer } from "@/application/manager-round-status";
import { cn } from "@/lib/utils";
import { Check } from "@/components/game/icons";

const text = messages.catalogue.roundStatus;

/**
 * Who finished the open round of the mercato and who is still bidding (#1168): one line per
 * participant, the ones who finished first, the player marked « toi ». Their state only, never
 * their bids nor how many: the bids stay secret.
 */
export function RoundStatusList({ round, players }: { round: number; players: RoundPlayer[] }) {
  const finished = players.filter((p) => p.finished).length;
  return (
    <div className="flex flex-col gap-2 rounded-card bg-game-card p-3.5 text-game-ink shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="round-status" className="font-game text-lg font-black uppercase">
          {text.title(round)}
        </h3>
        <span className="font-game text-base font-black tabular-nums text-game-gold-text">
          {text.count(finished, players.length)}
        </span>
      </div>
      <ul aria-labelledby="round-status" className="flex flex-col divide-y divide-border text-sm">
        {players.map((p) => (
          <li key={p.userId} className="flex min-h-11 items-center gap-2 py-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                p.finished ? "bg-game-win text-white" : "border-2 border-game-line",
              )}
            >
              {p.finished ? <Check /> : null}
            </span>
            <span className="min-w-0 flex-1 break-words font-semibold">
              {p.pseudo}
              {p.me && <span className="font-normal text-muted-foreground">, {text.me}</span>}
            </span>
            <span
              className={cn(
                "shrink-0 text-xs font-semibold",
                p.finished ? "text-success-text" : "text-muted-foreground",
              )}
            >
              {p.finished ? text.finished : text.playing}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
