import { messages } from "@/app/messages.fr";
import type { LoggedMerge } from "@/application/list-admin-actions";

const text = messages.adminLog.merge;

/** The file a merge deleted, folded under its line of the log: what to type to create it again (#3032). */
export function LostAthlete({
  name,
  lost,
}: {
  name: string;
  lost: NonNullable<LoggedMerge["lost"]>;
}) {
  const lines: [string, string | null][] = [
    [text.name, name],
    [text.country, lost.countryCode],
    [text.gender, messages.events.gender[lost.gender]],
    [text.birthDate, lost.birthDate && lost.birthDate.split("-").reverse().join("/")],
    [text.disciplines, lost.disciplines.join(", ")],
    [
      text.records,
      lost.records
        .map((r) => text.record(r.discipline, r.surface === "indoor", r.kind, r.mark))
        .join(", "),
    ],
    [text.price, lost.managerPrice === null ? null : text.credits(lost.managerPrice)],
    [text.wikidata, lost.wikidataId],
    [text.worldAthletics, lost.worldAthleticsId],
  ];
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline">
        {text.lost}
      </summary>
      <div className="flex flex-col gap-2 rounded-xl bg-muted p-3">
        <p>{text.hint}</p>
        <dl className="flex flex-col gap-1">
          {lines.map(
            ([label, value]) =>
              value && (
                <div key={label} className="flex flex-wrap gap-x-1.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words font-semibold">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </div>
    </details>
  );
}
