import type { AthleteDuplicate, DuplicateSide } from "@/application/edit-athlete";
import { CountryFlag } from "@/components/athletes/country-flag";

import { messages } from "../../messages.fr";
import { mergeAthleteAction, reviewDuplicateAction } from "./actions";

const text = messages.adminAthletes.duplicate;

function Side({ side }: { side: DuplicateSide }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-muted p-3">
      <p className="flex items-center gap-2 font-semibold">
        <span aria-hidden="true">
          <CountryFlag code={side.countryCode} />
        </span>
        <span className="min-w-0 break-words">{side.name}</span>
      </p>
      <p className="text-sm text-muted-foreground">
        {side.countryCode}, {side.discipline ?? text.noDiscipline}, {text.entries(side.entries)},{" "}
        {text.predictions(side.predictions)}, {side.fromWikidata ? text.wikidata : text.byHand}
      </p>
    </li>
  );
}

/** A possible duplicate (#1318): the two files, "Pas un doublon" or "Fusionner" (the merge of #1214). */
export function DuplicateCard({ duplicate }: { duplicate: AthleteDuplicate }) {
  const { a, b } = duplicate;
  // The merge keeps the most used file; on a tie, the first one.
  const [keep, drop] = b.entries > a.entries ? [b, a] : [a, b];
  return (
    <section
      aria-label={text.title(duplicate.remaining)}
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <h2 className="font-bold">{text.title(duplicate.remaining)}</h2>
      <p className="text-sm text-muted-foreground">
        {duplicate.sameSpelling ? text.reasonSpelling : text.reasonAccent}
      </p>
      <ul className="flex flex-col gap-2">
        <Side side={a} />
        <Side side={b} />
      </ul>
      <p className="text-sm text-muted-foreground">{text.keepsMostUsed}</p>
      <div className="flex gap-2">
        <form action={reviewDuplicateAction} className="flex-1">
          <input type="hidden" name="aId" value={a.athleteId} />
          <input type="hidden" name="bId" value={b.athleteId} />
          <button
            type="submit"
            className="min-h-11 w-full rounded-full border-2 border-border px-4 font-bold"
          >
            {text.notDuplicate}
          </button>
        </form>
        <form action={mergeAthleteAction} className="flex-1">
          <input type="hidden" name="athleteId" value={drop.athleteId} />
          <input type="hidden" name="intoId" value={keep.athleteId} />
          <input type="hidden" name="slug" value={drop.slug} />
          <button
            type="submit"
            className="min-h-11 w-full rounded-full bg-primary px-4 font-bold text-primary-foreground"
          >
            {text.merge}
          </button>
        </form>
      </div>
    </section>
  );
}
