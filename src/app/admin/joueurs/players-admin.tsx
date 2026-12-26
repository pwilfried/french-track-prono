"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { PlayerCounts } from "@/application/player-moderation";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { AdminList, type ListColumn } from "@/components/admin/admin-list";
import { PlayerSearch } from "@/components/admin/player-search";
import { isEmailSearch, PLAYERS_PAGE, type PlayerFilter } from "@/domain/player-search";
import { reportError } from "@/lib/report-error";

import { findPlayerByEmailAction, searchPlayersAction, type PlayerSearchResult } from "./actions";
import { fileHref, listHref, listStateOf, type ListState } from "./list-state";
import type { PlayerRow } from "./rows";

const text = messages.adminPlayers;

/** The pause in the typing after which a pseudo is searched. */
const TYPING_MS = 250;

/** The points of a player or, in their place, what the admin should see first. */
function PlayerStatus({ player }: { player: PlayerRow }) {
  if (!player.suspended && player.reports === 0)
    return (
      <span className="font-game font-bold tabular-nums text-foreground">
        {text.points(player.points)}
      </span>
    );
  return (
    <span
      className={
        player.suspended
          ? "inline-flex items-center gap-1.5 font-semibold text-muted-foreground"
          : "inline-flex items-center gap-1.5 font-semibold text-accent-text"
      }
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {player.suspended ? text.blocked : text.reported}
    </span>
  );
}

const columns: ListColumn<PlayerRow>[] = [
  {
    key: "player",
    label: text.column.player,
    cell: (p) => (
      <span className="inline-flex items-center gap-2">
        <Bib number={String(p.bib.number)} band={p.bib.color} size="sm" />
        <span className="break-words [overflow-wrap:anywhere]">{p.pseudo}</span>
        {p.isAdmin && (
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-ink">
            {text.admin}
          </span>
        )}
      </span>
    ),
  },
  { key: "club", label: text.column.club, cell: (p) => p.club ?? text.noClub },
  {
    key: "points",
    label: text.column.points,
    numeric: true,
    cell: (p) => <PlayerStatus player={p} />,
    cardSide: true,
  },
  {
    key: "predictions",
    label: text.column.predictions,
    numeric: true,
    cell: (p) => text.predictions(p.predictions),
    hideOnCard: true,
  },
  {
    key: "leagues",
    label: text.column.leagues,
    numeric: true,
    cell: (p) => p.leagues,
    hideOnCard: true,
  },
  {
    key: "activity",
    label: text.column.activity,
    cell: (p) => p.activityLabel,
    hideOnCard: true,
  },
  {
    key: "joined",
    label: text.column.joined,
    cell: (p) => p.joinedLabel,
    card: (p) => text.since(p.joinedLabel),
  },
];

type Page = { players: PlayerRow[]; total: number };

/**
 * What the list shows (#1323): each search, filter and page is read in the database. `page` is null
 * while an e-mail address is typed: nothing is searched before it is sent. The pseudo and the filter
 * follow in the address of the page, so that coming back from a file finds them again (#1324).
 */
function usePlayerPages(initial: Page & ListState) {
  // The browser's « back » shows the page as first loaded: the address has the latest search.
  const asked = listStateOf(Object.fromEntries(useSearchParams()));
  const [query, setQuery] = useState(asked.query);
  const [filter, setFilter] = useState<PlayerFilter>(asked.filter);
  const [page, setPage] = useState<Page | null>(initial);
  const [busy, setBusy] = useState<"search" | "more" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  /** Shows an answer, unless something else was asked meanwhile. */
  const show = async (
    kind: "search" | "more",
    read: () => Promise<PlayerSearchResult>,
    merge: (next: Page) => Page = (next) => next,
  ) => {
    window.clearTimeout(timer.current);
    const mine = ++turn.current;
    setBusy(kind);
    setError(null);
    let result: PlayerSearchResult;
    try {
      result = await read();
    } catch (failure) {
      reportError(failure, "admin-players");
      result = { error: "PLAYERS_UNAVAILABLE" };
    }
    if (mine !== turn.current) return;
    setBusy(null);
    if ("error" in result) setError(messages.errors[result.error]);
    else setPage(merge(result));
  };
  const keepInAddress = (wanted: string, by: PlayerFilter) =>
    window.history.replaceState(null, "", listHref({ query: wanted, filter: by }));
  const read = (wanted: string, by: PlayerFilter) => {
    keepInAddress(wanted, by);
    return show("search", () =>
      searchPlayersAction({ query: wanted, filter: by, offset: 0, limit: PLAYERS_PAGE }),
    );
  };
  const stale = asked.query !== initial.query || asked.filter !== initial.filter;
  const catchUp = useEffectEvent(() => {
    if (stale) void read(query, filter);
  });
  useEffect(() => {
    timer.current = window.setTimeout(() => catchUp());
    return () => window.clearTimeout(timer.current);
  }, []);

  return {
    query,
    filter,
    page,
    busy,
    error,
    type(next: string) {
      setQuery(next);
      window.clearTimeout(timer.current);
      if (isEmailSearch(next)) {
        turn.current++;
        setBusy(null);
        setError(null);
        setPage(null);
      } else {
        timer.current = window.setTimeout(() => void read(next, filter), TYPING_MS);
      }
    },
    submit() {
      if (isEmailSearch(query)) void show("search", () => findPlayerByEmailAction(query));
      else void read(query, filter);
    },
    pick(next: PlayerFilter) {
      setFilter(next);
      void read(query, next);
    },
    /**
     * A file opens: a search still waiting would change the address meanwhile, and Next.js would
     * then drop the opening. The address is written now instead, for the browser's « back ».
     */
    leave() {
      window.clearTimeout(timer.current);
      keepInAddress(query, filter);
    },
    more() {
      const seen = page?.players ?? [];
      void show(
        "more",
        () => searchPlayersAction({ query, filter, offset: seen.length, limit: PLAYERS_PAGE }),
        // A sign-up since the last page shifts the list: a player already shown is not repeated.
        (next) => ({
          players: [
            ...seen,
            ...next.players.filter((p) => !seen.some((already) => already.id === p.id)),
          ],
          total: next.total,
        }),
      );
    },
  };
}

function shownLabel(query: string, filter: PlayerFilter, page: Page | null): string | null {
  if (isEmailSearch(query)) return page && page.total > 0 ? text.foundByEmail : null;
  return text.shown(text.filter[filter], query.trim());
}

function emptyLabel(query: string): string {
  if (isEmailSearch(query)) return text.noEmail;
  return query.trim() ? text.noPseudo(query.trim()) : text.noPlayer;
}

/** The back-office list of players (#382, #1323): search and filters; each line opens a file. */
export function PlayersAdmin({
  initial,
  counts,
}: {
  initial: Page & ListState;
  counts: PlayerCounts;
}) {
  const list = usePlayerPages(initial);
  const players = list.page?.players ?? [];
  const left = (list.page?.total ?? 0) - players.length;

  return (
    <div className="flex flex-col gap-3">
      <PlayerSearch
        query={list.query}
        filter={list.filter}
        counts={counts}
        busy={list.busy === "search"}
        shown={shownLabel(list.query, list.filter, list.page)}
        onQuery={list.type}
        onSubmit={list.submit}
        onFilter={list.pick}
      />
      {/* An address being typed: nothing to show yet. */}
      {(list.page || list.error) && (
        <AdminList
          label={text.listLabel}
          items={players}
          getId={(p) => p.id}
          getLabel={(p) => p.pseudo}
          columns={columns}
          remote={{
            footer: (
              <div className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
                {left > 0 && (
                  <button
                    type="button"
                    disabled={list.busy !== null}
                    onClick={list.more}
                    className="min-h-12 rounded-xl border-2 border-border font-bold text-foreground disabled:opacity-60"
                  >
                    {list.busy === "more"
                      ? text.loadingMore
                      : text.more(Math.min(left, PLAYERS_PAGE))}
                  </button>
                )}
                <p>{text.range(players.length, players.length + Math.max(left, 0))}</p>
              </div>
            ),
          }}
          status={list.error ? "error" : "ready"}
          errorText={list.error ?? undefined}
          emptyText={emptyLabel(list.query)}
          hrefOf={(p) => fileHref(p.id, { query: list.query, filter: list.filter })}
          onOpen={list.leave}
        />
      )}
    </div>
  );
}
