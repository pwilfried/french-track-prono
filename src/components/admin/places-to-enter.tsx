import { messages } from "@/app/messages.fr";
import type { PlacesToEnter as Asked } from "@/domain/result-places";

const t = messages.placesToEnter;

/**
 * The places a results sheet must have for the games that count them after the podium (#3027), and
 * those nobody has yet: a warning, never a refusal. Read out as the admin fills the sheet in.
 */
export function PlacesToEnter({ games, places, missing }: Asked & { missing: number[] }) {
  return (
    <div
      role="status"
      className={`flex flex-col gap-1 rounded-2xl px-3.5 py-3 text-sm ${missing.length > 0 ? "bg-gold-soft text-gold-ink" : "bg-muted"}`}
    >
      <p className="font-bold">{t.ask(games, places)}</p>
      <p>{missing.length > 0 ? t.missing(missing) : t.complete}</p>
    </div>
  );
}
