import { mergeOrder } from "@/application/athlete-cleanup";
import type { AthleteDuplicate } from "@/application/edit-athlete";
import { DuplicateFile, MergeAthletes } from "@/components/admin/merge-athletes";

import { messages } from "../../messages.fr";
import { mergeAthleteAction, reviewDuplicateAction } from "./actions";

const text = messages.adminAthletes.duplicate;

/** A possible duplicate (#1318): the two files, "Pas un doublon" or "Fusionner" (the merge of #1214, asked first: #3032). */
export function DuplicateCard({ duplicate }: { duplicate: AthleteDuplicate }) {
  const { a, b } = duplicate;
  const { keep, drop } = mergeOrder(duplicate);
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
        <li>
          <DuplicateFile side={a} />
        </li>
        <li>
          <DuplicateFile side={b} />
        </li>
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
        <div className="flex-1">
          <MergeAthletes
            key={drop.athleteId}
            keep={keep}
            drop={drop}
            fields={{ slug: drop.slug }}
            action={mergeAthleteAction}
          />
        </div>
      </div>
    </section>
  );
}
