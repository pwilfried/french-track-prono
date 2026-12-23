"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId } from "react";

import { messages } from "@/app/messages.fr";

/** The league the duel is read in (#1839): a selector, the URL keeps the choice (`?duel=`). */
export function LeaguePicker({
  leagues,
  value,
}: {
  leagues: { id: string; name: string }[];
  value: string;
}) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold text-game-ink">
        {messages.photoFinish.leagueLabel}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const next = new URLSearchParams(params.toString());
          next.set("duel", event.target.value);
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }}
        className="min-h-11 w-full rounded-card border-2 border-game-edge-strong bg-game-card px-3 text-base font-bold text-game-ink"
      >
        {leagues.map((league) => (
          <option key={league.id} value={league.id}>
            {league.name}
          </option>
        ))}
      </select>
    </div>
  );
}
