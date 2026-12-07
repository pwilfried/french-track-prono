"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { messages } from "@/app/messages.fr";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";

export type SelectableLeague = {
  id: string;
  name: string;
  memberCount: number;
  isPublic: boolean;
  /** My place in it; absent when it could not be read. */
  place?: number;
  href: string;
};

const STORAGE_KEY = "ftp:last-league";

/**
 * The league shown in the « Ligues » view, as one full-width button that opens a sheet with all the
 * player's leagues and their place in each (#1385). The last league chosen is kept on the device and
 * shown again when the address names none.
 */
export function LeagueSelector({
  leagues,
  selectedId,
  namedInUrl,
  createHref,
}: {
  leagues: SelectableLeague[];
  selectedId: string;
  /** The address names a league: it wins over the one remembered. */
  namedInUrl: boolean;
  createHref: string;
}) {
  const text = messages.ranking.leagueSelector;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const selected = leagues.find((l) => l.id === selectedId) ?? leagues[0];

  useEffect(() => {
    if (namedInUrl) return;
    const kept = window.localStorage.getItem(STORAGE_KEY);
    const league = leagues.find((l) => l.id === kept);
    if (league && league.id !== selectedId) router.replace(league.href);
  }, [namedInUrl, leagues, selectedId, router]);

  if (!selected) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-[60px] w-full items-center gap-3 rounded-card border border-foreground/30 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true">🏆</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <strong className="truncate font-bold">{selected.name}</strong>
          <span className="truncate text-xs text-muted-foreground">
            {text.line(selected.memberCount, selected.isPublic)}
          </span>
        </span>
        <span className="shrink-0 text-sm font-bold text-gold-ink">{text.change}</span>
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={text.sheetTitle(leagues.length)}
      >
        <ul className="flex flex-col gap-2">
          {leagues.map((league) => (
            <li key={league.id}>
              <Link
                href={league.href}
                aria-current={league.id === selected.id ? "true" : undefined}
                onClick={() => {
                  window.localStorage.setItem(STORAGE_KEY, league.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex min-h-14 items-center gap-3 rounded-card px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  league.id === selected.id
                    ? "border-2 border-[#084595] dark:border-[#6ea8ff]"
                    : "border border-border",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate font-bold">{league.name}</strong>
                  <span className="text-xs text-muted-foreground">
                    {text.line(league.memberCount, league.isPublic)}
                  </span>
                </span>
                {league.place !== undefined && (
                  <span className="shrink-0 font-mono font-bold tabular-nums">
                    {text.place(league.place)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href={createHref}
          className="mt-3 flex min-h-11 items-center justify-center rounded-card border border-dashed border-border px-4 text-sm font-semibold"
        >
          {text.createOrJoin}
        </Link>
      </BottomSheet>
    </>
  );
}
