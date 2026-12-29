import { messages } from "@/app/messages.fr";

const t = messages.finishedSeasons;

/**
 * The warning before a result is sent (#3012): Manager seasons already over play the competition, and
 * a corrected result may change their champion. Nothing without one.
 */
export function FinishedSeasons({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-gold-soft px-3.5 py-3 text-sm text-gold-ink">
      <p className="font-bold">{t.title(count)}</p>
      <p>{t.warning(count)}</p>
    </div>
  );
}
