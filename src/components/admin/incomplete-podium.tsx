import { messages } from "@/app/messages.fr";

const t = messages.incompletePodium;

/**
 * « Podium incomplet » (#2382): the warning before a result with one or two ranked athletes is
 * sent. `taken` are the places given, `empty` the ones nobody took; on a heat (`final` false) no
 * points are at stake, only the sheet is to be checked.
 */
export function IncompletePodium({
  taken,
  empty,
  final = true,
}: {
  taken: number[];
  empty: number[];
  final?: boolean;
}) {
  if (empty.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-gold-soft px-3.5 py-3 text-sm text-gold-ink">
      <p className="font-bold">{t.title}</p>
      <p>{final ? t.warning([...new Set(taken)], empty) : t.heat(empty)}</p>
    </div>
  );
}
