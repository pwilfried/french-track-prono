import { UseCaseError } from "@/application/errors";
import {
  countAdminPlayers,
  listAdminPlayers,
  type PlayerCounts,
  type PlayerPage,
} from "@/application/player-moderation";
import { ErrorNotice } from "@/components/error-notice";
import { createSupabasePlayerModerationRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { ReportsCard } from "../signalements/reports-card";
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
      <ReportsCard count={counts.toHandle} />
      <PlayersAdmin
        key={listHref(state)}
        initial={{ players: page.players.map(playerRow), total: page.total, ...state }}
        counts={counts}
      />
    </AdminShell>
  );
}
