"use client";

import { useSearchParams } from "next/navigation";

import type { AdminLeague } from "@/application/league-moderation";
import { messages } from "@/app/messages.fr";
import { AdminList, type ListColumn, type ListFeedback } from "@/components/admin/admin-list";
import { StatusDot } from "@/components/admin/status-dot";
import { leagueCapacity } from "@/domain/league";

import { deleteLeaguesAction, dismissReportsAction, type LeagueListResult } from "./actions";
import { fileHref, LEAGUE_FILTERS, listHref, listStateOf, type LeagueFilter } from "./list-state";

const text = messages.adminLeagues;

export type LeagueRow = AdminLeague & { createdLabel: string };

const feedback = (result: LeagueListResult, message: (count: number) => string): ListFeedback =>
  result.error ? { error: messages.errors[result.error] } : { message: message(result.count ?? 0) };

/** How full a league is: a bar under its member count; the official one has no limit. */
function Fill({ league }: { league: LeagueRow }) {
  if (league.isOfficial) return text.officialMembers(league.memberCount);
  const capacity = leagueCapacity(league.isPublic);
  return (
    <span className="flex min-w-28 flex-col gap-1">
      {text.members(league.memberCount, capacity)}
      <span aria-hidden="true" className="h-1.5 rounded-full bg-muted">
        <span
          className="block h-1.5 rounded-full bg-brand"
          style={{ width: `${Math.min(100, (league.memberCount / capacity) * 100)}%` }}
        />
      </span>
    </span>
  );
}

const columns: ListColumn<LeagueRow>[] = [
  {
    key: "name",
    label: text.column.name,
    sort: (a, b) => a.name.localeCompare(b.name, "fr"),
    cell: (l) => <span className="[overflow-wrap:anywhere]">{l.name}</span>,
  },
  {
    key: "kind",
    label: text.column.kind,
    cell: (l) => (l.isPublic ? text.public : text.private),
    card: (l) => text.card(l.isPublic, l.memberCount),
  },
  {
    key: "owner",
    label: text.column.owner,
    cell: (l) => l.owner ?? text.noOwner,
    hideOnCard: true,
  },
  {
    key: "members",
    label: text.column.members,
    sort: (a, b) => a.memberCount - b.memberCount,
    cell: (l) => <Fill league={l} />,
    hideOnCard: true,
  },
  {
    key: "status",
    label: text.column.status,
    cell: (l) => (
      <span className="flex flex-col items-start gap-0.5">
        {l.isOfficial && <StatusDot label={text.official} tone="gold" />}
        {l.reportCount > 0 && <StatusDot label={text.reported} tone="urgent" />}
        {l.ownerIdle && <StatusDot label={text.idle} />}
      </span>
    ),
    cardSide: true,
  },
  {
    key: "created",
    label: text.column.created,
    sort: (a, b) => a.createdAt.localeCompare(b.createdAt),
    cell: (l) => l.createdLabel,
    hideOnCard: true,
  },
];

const TESTS: Record<LeagueFilter, (league: LeagueRow) => boolean> = {
  all: () => true,
  idle: (l) => l.ownerIdle,
  reported: (l) => l.reportCount > 0,
};

/**
 * The back-office list of leagues (#383, #1326): each line opens a file. The search and the chip
 * follow in the address of the page, so that coming back from a file finds them again.
 */
export function LeaguesAdmin({ leagues }: { leagues: LeagueRow[] }) {
  const state = listStateOf(Object.fromEntries(useSearchParams()));
  return (
    <AdminList
      label={text.listLabel}
      items={leagues}
      getId={(l) => l.id}
      getLabel={(l) => l.name}
      columns={columns}
      searchText={(l) => `${l.name} ${l.owner ?? ""}`}
      searchLabel={text.searchLabel}
      searchPlaceholder={text.searchPlaceholder}
      filters={LEAGUE_FILTERS.map((key) => ({
        key,
        label: text.filter[key],
        test: TESTS[key],
      }))}
      defaultFilter={state.filter}
      defaultQuery={state.query}
      onView={({ query, filter }) =>
        window.history.replaceState(
          null,
          "",
          listHref(listStateOf({ nom: query, filtre: filter ?? undefined })),
        )
      }
      hrefOf={(l) => fileHref(l.id, state)}
      emptyText={text.noLeague}
      bulkActions={[
        {
          key: "dismiss",
          label: text.dismissMany,
          run: async (ids) => feedback(await dismissReportsAction(ids), text.dismissedCount),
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
          run: async (ids) => feedback(await deleteLeaguesAction(ids), text.removedCount),
        },
      ]}
      pageSize={25}
    />
  );
}
