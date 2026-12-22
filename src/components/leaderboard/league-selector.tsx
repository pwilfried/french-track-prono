"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";

import { messages } from "@/app/messages.fr";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";
import { ChevronRight, Cup } from "@/components/game/icons";

export type SelectableLeague = {
  id: string;
  name: string;
  memberCount: number;
  isPublic: boolean;
  href: string;
};

const STORAGE_KEY = "ftp:last-league";

/** One choice of the sheet, and the frame of the one chosen. */
const choiceClass =
  "flex min-h-14 items-center gap-3 rounded-card px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const selectedClass = "border-2 border-game-gold";

/** My place in each league by id, streamed after the page (#1953); a league left out has none. */
export type LeaguePlaces = Promise<Record<string, number>>;

/** My place in one league, once the places are read. */
function LeaguePlace({ places, id }: { places: LeaguePlaces; id: string }) {
  const place = use(places)[id];
  if (place === undefined) return null;
  return (
    <span className="shrink-0 font-game font-bold tabular-nums">
      {messages.ranking.leagueSelector.place(place)}
    </span>
  );
}

/** « Tous les joueurs » of « Ce soir » (#1435): one more choice, last in the sheet. */
export type EveryoneChoice = { href: string; selected: boolean };

/**
 * The league shown in the « Ligues » and « Ce soir » views (#1385, #1435), as one full-width
 * button that opens a sheet with all the player's leagues and their place in each, and in
 * « Ce soir » « Tous les joueurs » too. The last league chosen is kept on the device and shown
 * again, in both views, when the address names none. The places come later, streamed: the
 * sheet lists the leagues without them meanwhile (#1953).
 */
export function LeagueSelector({
  leagues,
  selectedId,
  namedInUrl,
  createHref,
  everyone,
  places,
}: {
  leagues: SelectableLeague[];
  selectedId: string | null;
  /** The address names a league: it wins over the one remembered. */
  namedInUrl: boolean;
  createHref: string;
  everyone?: EveryoneChoice;
  /** My place in each league; absent: none shown. */
  places?: LeaguePlaces;
}) {
  const text = messages.ranking.leagueSelector;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const all = everyone?.selected ?? false;
  const selected = all ? null : (leagues.find((l) => l.id === selectedId) ?? leagues[0]);

  useEffect(() => {
    if (namedInUrl) return;
    const kept = window.localStorage.getItem(STORAGE_KEY);
    const league = leagues.find((l) => l.id === kept);
    if (league && league.id !== selectedId) router.replace(league.href);
  }, [namedInUrl, leagues, selectedId, router]);

  if (!selected && !all) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-[60px] w-full items-center gap-3 rounded-card border border-foreground/30 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Cup className="size-5 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col">
          <strong className="truncate font-bold">{selected?.name ?? text.everyone}</strong>
          <span className="truncate text-xs text-muted-foreground">
            {selected ? text.line(selected.memberCount, selected.isPublic) : text.everyoneLine}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-gold-ink">
          {text.change}
          <ChevronRight className="size-4" />
        </span>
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
                aria-current={league.id === selected?.id ? "true" : undefined}
                onClick={() => {
                  window.localStorage.setItem(STORAGE_KEY, league.id);
                  setOpen(false);
                }}
                className={cn(
                  choiceClass,
                  league.id === selected?.id ? selectedClass : "border border-border",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate font-bold">{league.name}</strong>
                  <span className="text-xs text-muted-foreground">
                    {text.line(league.memberCount, league.isPublic)}
                  </span>
                </span>
                {places && (
                  <Suspense fallback={null}>
                    <LeaguePlace places={places} id={league.id} />
                  </Suspense>
                )}
              </Link>
            </li>
          ))}
          {everyone && (
            <li>
              <Link
                href={everyone.href}
                aria-current={all ? "true" : undefined}
                onClick={() => setOpen(false)}
                className={cn(choiceClass, all ? selectedClass : "border border-border")}
              >
                <Cup className="size-5 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate font-bold">{text.everyone}</strong>
                  <span className="text-xs text-muted-foreground">{text.everyoneLine}</span>
                </span>
              </Link>
            </li>
          )}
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
