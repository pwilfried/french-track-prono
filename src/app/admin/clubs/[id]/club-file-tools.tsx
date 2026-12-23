"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { matchesClub } from "@/domain/club";

import { mergeClubAction } from "../actions";
import { ClubForm } from "../club-forms";

const text = messages.adminClubFile;
const list = messages.adminClubs;
const button =
  "inline-flex min-h-12 items-center justify-center rounded-xl border border-border px-3 font-bold disabled:opacity-60";

type Other = { id: string; name: string; city: string; department: string; playerCount: number };

/** « Modifier » and « Fusionner dans… » on the file: the same two actions as the list, in place. */
export function ClubFileTools({
  club,
  others,
}: {
  club: { id: string; name: string; city: string; department: string };
  others: Other[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"edit" | "merge" | null>(null);
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<Other | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const found = search.trim() ? others.filter((o) => matchesClub(search, o)).slice(0, 5) : [];
  const toggle = (next: "edit" | "merge") => {
    setMode(mode === next ? null : next);
    setTarget(null);
    setError(null);
  };
  const merge = (into: Other) =>
    start(async () => {
      const result = await mergeClubAction(club.id, into.id);
      if (result.error) setError(messages.errors[result.error]);
      // This club is gone: its file is now the one of the club kept.
      else router.replace(`/admin/clubs/${into.id}`);
    });

  return (
    <section aria-label={text.toolsLabel} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-expanded={mode === "edit"}
          onClick={() => toggle("edit")}
          className={button}
        >
          {text.edit}
        </button>
        <button
          type="button"
          aria-expanded={mode === "merge"}
          onClick={() => toggle("merge")}
          className={button}
        >
          {text.mergeInto}
        </button>
      </div>

      {mode === "edit" && (
        <div className="rounded-card border border-border p-3.5">
          <ClubForm club={club} />
        </div>
      )}

      {mode === "merge" && (
        <div className="flex flex-col gap-2 rounded-card border border-border p-3.5">
          {target ? (
            <>
              <p className="font-semibold">{list.mergeTitle(club.name, target.name)}</p>
              <p className="text-sm text-muted-foreground">{list.mergeBody}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setTarget(null)}
                  className={button}
                >
                  {text.cancel}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => merge(target)}
                  className={`${button} border-0 bg-brand text-brand-foreground`}
                >
                  {pending ? text.pending : list.mergeSubmit}
                </button>
              </div>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm font-bold">
                {list.mergeSearch}
                <input
                  type="search"
                  value={search}
                  maxLength={80}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-h-11 rounded-xl border-2 border-border bg-background px-2.5 text-base focus-visible:border-primary focus-visible:outline-none"
                />
              </label>
              <ul className="flex flex-col gap-1">
                {found.map((other) => (
                  <li key={other.id}>
                    <button
                      type="button"
                      onClick={() => setTarget(other)}
                      className="flex min-h-11 w-full flex-col items-start justify-center rounded-xl px-2 text-left hover:bg-brand-soft"
                    >
                      <span className="font-semibold">{other.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {[other.city, other.department, list.players(other.playerCount)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm font-semibold text-accent-text">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
