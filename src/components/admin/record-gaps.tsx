import { messages } from "@/app/messages.fr";
import type { RecordGap } from "@/domain/record-gap";

const t = messages.recordGaps;

/** A gap with the name of its athlete, as the screens show it. */
export type NamedRecordGap = RecordGap & { name: string };

/**
 * The boxes « PB » and « SB » ticked with a mark that does not beat the known record (#2396): a
 * warning before a sheet is sent, never a refusal. Nothing without a gap.
 */
export function RecordGaps({ gaps }: { gaps: NamedRecordGap[] }) {
  if (gaps.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-gold-soft px-3.5 py-3 text-sm text-gold-ink">
      <p className="font-bold">{t.title}</p>
      <ul className="flex flex-col gap-1">
        {gaps.map((g) => (
          <li key={`${g.athleteId}-${g.kind}`} className="break-words">
            <strong>{g.name}</strong> : {t.line(g.kind, g.mark, g.known)}
          </li>
        ))}
      </ul>
      <p>{t.kept}</p>
    </div>
  );
}
