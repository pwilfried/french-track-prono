"use client";

import { useEffect, useRef, useState } from "react";

import type { PlayerCounts, PlayerLeague } from "@/application/player-moderation";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import {
  AdminList,
  type DetailContext,
  type ListColumn,
  type ListFeedback,
} from "@/components/admin/admin-list";
import { PlayerSearch } from "@/components/admin/player-search";
import { isEmailSearch, PLAYERS_PAGE, type PlayerFilter } from "@/domain/player-search";
import { PSEUDO_MAX_LENGTH, suggestedPseudo } from "@/domain/profile";
import { reportError } from "@/lib/report-error";

import {
  deletePlayersAction,
  findPlayerByEmailAction,
  playerLeaguesAction,
  readPlayerAction,
  renamePlayerAction,
  searchPlayersAction,
  setBlockedAction,
  signPlayerOutAction,
  type PlayerListResult,
  type PlayerSearchResult,
} from "./actions";
import type { PlayerRow } from "./rows";

const text = messages.adminPlayers;

/** The pause in the typing after which a pseudo is searched. */
const TYPING_MS = 250;

const field =
  "min-h-11 min-w-0 rounded-xl border-2 border-border bg-background px-2.5 text-base focus-visible:border-primary focus-visible:outline-none";

/** The points of a player or, in their place, what the admin should see first. */
function PlayerStatus({ player }: { player: PlayerRow }) {
  if (!player.blocked && player.reports === 0)
    return (
      <span className="font-game font-bold tabular-nums text-foreground">
        {text.points(player.points)}
      </span>
    );
  return (
    <span
      className={
        player.blocked
          ? "inline-flex items-center gap-1.5 font-semibold text-muted-foreground"
          : "inline-flex items-center gap-1.5 font-semibold text-accent-text"
      }
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {player.blocked ? text.blocked : text.reported}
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
 * while an e-mail address is typed: nothing is searched before it is sent.
 */
function usePlayerPages(initial: Page) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PlayerFilter>("all");
  const [page, setPage] = useState<Page | null>(initial);
  const [busy, setBusy] = useState<"search" | "more" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  // An action or its « Annuler » ends later: it reads again what is on screen by then.
  const latest = useRef({ query, filter, page });
  useEffect(() => {
    latest.current = { query, filter, page };
  }, [query, filter, page]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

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
  const read = (wanted: string, by: PlayerFilter, limit = PLAYERS_PAGE) =>
    show("search", () => searchPlayersAction({ query: wanted, filter: by, offset: 0, limit }));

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
    /** After an action: the same lines again. A player found by e-mail is not searched again. */
    async refresh() {
      const now = latest.current;
      if (!isEmailSearch(now.query)) {
        await read(now.query, now.filter, Math.max(PLAYERS_PAGE, now.page?.players.length ?? 0));
        return;
      }
      const found = now.page?.players[0];
      if (found) await show("search", () => readPlayerAction(found.id));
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

/**
 * The back-office list of players (#382, #1323): search, filters, the player's sheet, suspend,
 * rename (#1213), sign out of every device (#2381) and delete.
 */
export function PlayersAdmin({ initial, counts }: { initial: Page; counts: PlayerCounts }) {
  const list = usePlayerPages(initial);
  const players = list.page?.players ?? [];
  const left = (list.page?.total ?? 0) - players.length;
  const notAdmin = (ids: string[]) =>
    ids.filter((id) => !players.find((p) => p.id === id)?.isAdmin);

  /** Reads the list again, then says what the action did, with « Annuler » when it can be undone. */
  const done = async (
    result: PlayerListResult,
    message: (count: number) => string,
    undo?: () => Promise<PlayerListResult>,
  ): Promise<ListFeedback> => {
    await list.refresh();
    if (result.error) return { error: messages.errors[result.error] };
    return {
      message: message(result.count ?? 0),
      undo: undo
        ? async () => {
            const undone = await undo();
            await list.refresh();
            // The list says that the action failed.
            if (undone.error) throw new Error(undone.error);
          }
        : undefined,
    };
  };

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
          bulkActions={[
            {
              key: "block",
              label: text.block,
              run: async (ids) => {
                const targets = notAdmin(ids);
                return done(await setBlockedAction(targets, true), text.blockedCount, () =>
                  setBlockedAction(targets, false),
                );
              },
            },
            {
              key: "delete",
              label: text.removeMany,
              danger: true,
              confirm: (count) => ({
                title: text.removeTitle(count),
                body: text.removeBody,
                submit: text.removeSubmit,
              }),
              run: async (ids) => done(await deletePlayersAction(notAdmin(ids)), text.removedCount),
            },
          ]}
          renderDetail={(player, context) => (
            <PlayerSheet key={player.id} player={player} context={context} done={done} />
          )}
        />
      )}
    </div>
  );
}

type Done = (
  result: PlayerListResult,
  message: (count: number) => string,
  undo?: () => Promise<PlayerListResult>,
) => Promise<ListFeedback>;

function PlayerSheet({
  player,
  context,
  done,
}: {
  player: PlayerRow;
  context: DetailContext;
  done: Done;
}) {
  const [leagues, setLeagues] = useState<PlayerLeague[] | "loading" | "error">("loading");
  // Opened on a click: the random suggestion never meets a server render.
  const [pseudo, setPseudo] = useState(suggestedPseudo);
  useEffect(() => {
    let live = true;
    void playerLeaguesAction(player.id).then((result) => {
      if (live) setLeagues(result.leagues ?? "error");
    });
    return () => {
      live = false;
    };
  }, [player.id]);

  const stats = [
    [player.rank ? `#${player.rank}` : text.notRanked, text.stat.rank],
    [String(player.predictions), text.stat.predictions],
    [String(player.leagues), text.stat.leagues],
  ];
  const toggle = async () => {
    const result = await setBlockedAction([player.id], !player.blocked);
    context.notify(
      await done(result, player.blocked ? text.unblockedCount : text.blockedCount, () =>
        setBlockedAction([player.id], player.blocked),
      ),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        <Bib
          number={String(player.bib.number)}
          band={player.bib.color}
          size="sm"
          className="mr-1.5 align-middle"
        />
        {text.since(player.joinedLabel)} · {player.club ?? text.noClub}
      </p>
      <dl className="grid grid-cols-3 gap-2">
        {stats.map(([value, label]) => (
          <div key={label} className="flex flex-col items-center rounded-2xl bg-muted p-3">
            <dd className="font-game tabular-nums text-2xl font-bold">{value}</dd>
            <dt className="text-xs text-muted-foreground">{label}</dt>
          </div>
        ))}
      </dl>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-bold text-muted-foreground">{text.leaguesTitle}</h3>
        {leagues === "loading" ? (
          <p role="status" className="text-sm text-muted-foreground">
            {text.leaguesLoading}
          </p>
        ) : leagues === "error" ? (
          <p role="alert" className="text-sm text-accent-text">
            {messages.errors.PLAYERS_UNAVAILABLE}
          </p>
        ) : leagues.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.noLeague}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {leagues.map((l) => (
              <li key={l.id}>{text.leagueRank(l.name, l.rank, l.memberCount)}</li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-bold text-muted-foreground">{text.reportsTitle}</h3>
        <p className="text-sm">{text.reports(player.reports)}</p>
      </section>
      {!player.isAdmin && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            context.confirm(
              {
                title: text.renameConfirmTitle(player.pseudo, pseudo.trim()),
                body: text.renameConfirmBody,
                submit: text.renameSubmit,
              },
              async () => done(await renamePlayerAction(player.id, pseudo), () => text.renamed),
            );
          }}
        >
          <h3 className="text-sm font-bold text-muted-foreground">{text.renameTitle}</h3>
          <label className="flex flex-col gap-1 text-sm font-bold">
            {text.renameLabel}
            <input
              name="pseudo"
              value={pseudo}
              onChange={(event) => setPseudo(event.target.value)}
              maxLength={PSEUDO_MAX_LENGTH}
              required
              autoComplete="off"
              className={field}
            />
          </label>
          <p className="text-xs text-muted-foreground">{text.renameHint}</p>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 font-bold"
          >
            {text.rename}
          </button>
        </form>
      )}
      {!player.isAdmin && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-muted-foreground">{text.stolenTitle}</h3>
          <p className="text-sm">{text.stolenHelp}</p>
          <button
            type="button"
            onClick={() =>
              context.confirm(
                {
                  title: text.signOutConfirmTitle(player.pseudo),
                  body: text.signOutConfirmBody,
                  submit: text.signOutSubmit,
                },
                async () => done(await signPlayerOutAction(player.id), () => text.signedOut),
              )
            }
            className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 font-bold"
          >
            {text.signOut}
          </button>
        </section>
      )}
      {player.isAdmin ? (
        <p className="text-sm text-muted-foreground">{text.adminNote}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggle}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-brand px-4 font-bold text-brand-foreground"
          >
            {player.blocked ? text.unblock : text.block}
          </button>
          <button
            type="button"
            onClick={() =>
              context.confirm(
                {
                  title: text.removeTitle(1, player.pseudo),
                  body: text.removeBody,
                  submit: text.removeSubmit,
                },
                async () => {
                  const result = await deletePlayersAction([player.id]);
                  if (!result.error) context.close();
                  return done(result, text.removedCount);
                },
              )
            }
            className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 font-bold text-accent-text"
          >
            {text.remove}
          </button>
        </div>
      )}
    </div>
  );
}
