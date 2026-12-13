"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

import { messages } from "@/app/messages.fr";

import { myPredictionsHref } from "./href";

const text = messages.myPredictions.scored;

/**
 * The « Compétition » list of « Corrigés » (#1347): « Toutes » or one; choosing one opens it at
 * once, the list greyed while it loads.
 */
export function CompetitionSelect({
  competitions,
  selected,
}: {
  competitions: { slug: string; name: string }[];
  selected: string | null;
}) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-bold uppercase tracking-wide text-game-ink-muted">
        {text.competition}
      </label>
      <select
        id={id}
        value={selected ?? ""}
        disabled={pending}
        aria-busy={pending}
        onChange={(event) => {
          const slug = event.target.value || null;
          startTransition(() => router.push(myPredictionsHref("scored", { competition: slug })));
        }}
        className="min-h-11 w-full rounded-xl bg-game-card px-3 text-sm font-semibold text-game-ink ring-1 ring-game-edge ring-inset disabled:opacity-60"
      >
        <option value="">{text.all}</option>
        {competitions.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}
