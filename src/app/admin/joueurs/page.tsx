import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import {
  countAdminPlayers,
  listAdminPlayers,
  type PlayerCounts,
  type PlayerPage,
} from "@/application/player-moderation";
import { ErrorNotice } from "@/components/error-notice";
import { ChevronRight } from "@/components/game/icons";
import { createSupabasePlayerModerationRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { listHref, listStateOf } from "./list-state";
import { PlayersAdmin } from "./players-admin";
import { playerRow } from "./rows";

const text = messages.adminPlayers;

/** Back-office « Joueurs » (#343, #382, #1323): its first page and its counters, from the database. */
export default async function AdminPlayersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const state = listStateOf(search);
  const players = createSupabasePlayerModerationRepository(client);
  let read: [PlayerPage, PlayerCounts] | null;
  try {
    read = await Promise.all([
      listAdminPlayers({ players }).execute(state),
      countAdminPlayers({ players }).execute(),
    ]);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    read = null;
  }

  if (!read) {
    return (
      <AdminShell title={text.title} section="players" wide>
        <p className="text-sm text-muted-foreground">{text.subtitle}</p>
        <ErrorNotice retryHref="/admin/joueurs" message={messages.errors.PLAYERS_UNAVAILABLE} />
      </AdminShell>
    );
  }
  const [page, counts] = read;
  return (
    <AdminShell title={text.title} section="players" wide>
      <p className="text-sm text-muted-foreground">{text.summary(counts.all, counts.activeWeek)}</p>
      {search.supprime === "1" && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.deleted}
        </p>
      )}
      {counts.toHandle > 0 && <ReportsCard count={counts.toHandle} />}
      <PlayersAdmin
        // The card above changes the filter in the address: the list starts again from it.
        key={listHref(state)}
        initial={{ players: page.players.map(playerRow), total: page.total, ...state }}
        counts={counts}
      />
    </AdminShell>
  );
}

/** What the players reported and nobody handled yet: the players concerned, until #1925. */
function ReportsCard({ count }: { count: number }) {
  return (
    <Link
      href={listHref({ query: "", filter: "reported" })}
      className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card p-3.5"
    >
      <span className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-primary px-2 font-game text-lg font-bold tabular-nums text-primary-foreground">
        {count}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">{text.toHandle}</span>
        <span className="text-sm text-muted-foreground">{text.toHandleHelp}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
