import { messages } from "@/app/messages.fr";
import type { SuggestionStatus } from "@/domain/suggestion";
import { cn } from "@/lib/utils";

const text = messages.suggestions;

const STEPS = ["received", "studying", "planned", "done"] as const;
/** Where the baton rests on the track, in %; the finish line is at 92. */
const AT: Record<(typeof STEPS)[number], number> = {
  received: 8,
  studying: 36,
  planned: 64,
  done: 92,
};
/** The labels: the first starts at the left edge, the last ends at the right edge. */
const LABEL_AT = [0, 36, 64, 100];
const LABEL_SHIFT = ["", "-translate-x-1/2", "-translate-x-1/2", "-translate-x-full"];

/**
 * The four steps of a suggestion as a running track (#2097): Reçue, À l'étude, Prévue, Faite, with
 * the baton on the current one. The text « Étape : Prévue » says the same for a screen reader.
 * « Pas pour l'instant » has no track: it is shown as text. The baton is still, so nothing moves.
 */
export function SuggestionTrack({ status }: { status: SuggestionStatus }) {
  if (status === "declined") {
    return <p className="text-sm font-bold text-game-ink-soft">{text.status.declined}</p>;
  }
  return (
    <div>
      <div
        aria-hidden="true"
        className="relative h-[30px] overflow-hidden rounded-md bg-game-tartan"
      >
        {[8, 36, 64].map((left) => (
          <span
            key={left}
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/60"
            style={{ left: `${left}%` }}
          />
        ))}
        <span
          className="absolute inset-y-0 w-3 -translate-x-1/2 bg-[repeating-conic-gradient(#fff_0_25%,#111_0_50%)] bg-[length:12px_12px]"
          style={{ left: "92%" }}
        />
        <span
          data-testid="baton"
          className="absolute top-1/2 box-border h-3 w-11 -translate-x-1/2 -translate-y-1/2 -rotate-[14deg] rounded-md border-2 border-game-night bg-game-gold"
          style={{ left: `${AT[status]}%` }}
        />
      </div>
      <ol aria-label={text.list.step(text.status[status])} className="relative mt-1 h-[18px]">
        {STEPS.map((step, i) => (
          <li
            key={step}
            aria-current={step === status ? "step" : undefined}
            className={cn(
              "absolute text-xs whitespace-nowrap",
              LABEL_SHIFT[i],
              step === status ? "font-extrabold text-game-ink" : "font-medium text-game-ink-soft",
            )}
            style={{ left: `${LABEL_AT[i]}%` }}
          >
            {text.status[step]}
          </li>
        ))}
      </ol>
    </div>
  );
}
