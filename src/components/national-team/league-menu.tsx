"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { NationalTeamLeague } from "@/application/national-team";
import { cn } from "@/lib/utils";

const text = messages.nationalTeam.ranking;

/** « Afficher »: every player, or one of the reader's leagues; the URL keeps the choice (`?ligue=`). */
export function LeagueMenu({
  leagues,
  selected,
  path,
}: {
  /** At least one. */
  leagues: Pick<NationalTeamLeague, "leagueId" | "name">[];
  /** Null: every player. */
  selected: string | null;
  /** The page of the ranking. */
  path: string;
}) {
  const id = useId();
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {text.show}
      </label>
      <select
        id={id}
        value={selected ?? ""}
        aria-busy={loading || undefined}
        onChange={(event) => {
          const league = event.target.value;
          startTransition(() =>
            router.replace(league ? `${path}?ligue=${encodeURIComponent(league)}` : path, {
              scroll: false,
            }),
          );
        }}
        className={cn(
          "min-h-12 w-full rounded-xl border-2 border-game-edge-strong bg-game-card px-3 text-base font-bold text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
          loading && "opacity-60",
        )}
      >
        <option value="">{text.everyone}</option>
        {leagues.map(({ leagueId, name }) => (
          <option key={leagueId} value={leagueId}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
