import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getPlayerFile, type PlayerFile } from "@/application/player-file";
import { StatTiles } from "@/components/admin/stat-tiles";
import { ErrorNotice } from "@/components/error-notice";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import { createSupabasePlayerModerationRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { FILE_TABS, fileHref, listHref, listStateOf } from "../list-state";
import { dayLabel, sinceLabel } from "../rows";
import { ActivityTab, ModerationTab, SupportTab } from "./tabs";

const text = messages.adminPlayers.file;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The file of a player (#1324, mock-up boards/1323): who they are in three figures, then what they
 * play, what helps to answer them, and what moderates them. Never their e-mail address.
 */
export default async function AdminPlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { client } = await adminOnly();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const search = await searchParams;
  const state = listStateOf(search);
  const tab = FILE_TABS.find((t) => t === search.onglet) ?? "activite";
  const back = { href: listHref(state), label: text.back };

  let file: PlayerFile | null;
  try {
    file = await getPlayerFile({
      players: createSupabasePlayerModerationRepository(client),
    }).execute({ playerId: id });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return (
      <AdminShell title={text.back} back={back} section="players">
        <ErrorNotice
          retryHref={fileHref(id, state, tab)}
          message={messages.errors.PLAYERS_UNAVAILABLE}
        />
      </AdminShell>
    );
  }
  if (!file) notFound();

  const { player, suspension } = file;
  const now = new Date();
  const stats = [
    { value: String(player.points), label: text.points(player.points), gold: true },
    {
      value: player.rank ? text.rank(player.rank) : null,
      none: text.noRank,
      label: text.rankLabel,
    },
    { value: String(player.predictions), label: text.predictions(player.predictions) },
  ];
  return (
    <AdminShell
      title={player.pseudo}
      back={back}
      section="players"
      kicker={text.kicker(
        dayLabel(player.joinedAt),
        player.club,
        sinceLabel(player.lastActiveAt, now),
      )}
    >
      {suspension && (
        <p className="self-start rounded-full border-2 border-border px-3 py-1 text-sm font-bold">
          {suspension.endsAt
            ? text.suspendedUntil(dayLabel(suspension.endsAt))
            : text.suspendedForGood}
        </p>
      )}
      <StatTiles stats={stats} />
      <ViewTabs
        label={text.tabs}
        idPrefix="fiche"
        panelId="fiche"
        selected={tab}
        fit
        tabs={FILE_TABS.map((t) => ({
          id: t,
          label: text.tab[t],
          href: fileHref(id, state, t),
          badge:
            t === "moderation"
              ? { count: player.reports, srLabel: text.reportsBadge(player.reports) }
              : undefined,
        }))}
      />
      <div
        id="fiche"
        {...tabPanelProps(FILE_TABS.length, "fiche", tab)}
        className="flex flex-col gap-4"
      >
        {tab === "activite" && <ActivityTab file={file} />}
        {tab === "support" && <SupportTab file={file} now={now} />}
        {tab === "moderation" && <ModerationTab file={file} />}
      </div>
    </AdminShell>
  );
}
