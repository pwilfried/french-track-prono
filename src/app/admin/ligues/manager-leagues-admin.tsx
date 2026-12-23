"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type {
  AdminManagerLeague,
  AdminManagerMember,
} from "@/application/manager-league-moderation";
import { messages } from "@/app/messages.fr";
import {
  AdminList,
  type DetailContext,
  type ListColumn,
  type ListFeedback,
} from "@/components/admin/admin-list";
import { Bib } from "@/components/game/bib";
import { LEAGUE_NAME_MAX } from "@/domain/league";

import {
  deleteManagerLeaguesAction,
  managerMembersAction,
  removeManagerMemberAction,
  renameManagerLeagueAction,
  type LeagueListResult,
} from "./actions";

const text = messages.adminManagerLeagues;

/** A Manager league with its dates written out by the page (Paris time). */
export type ManagerLeagueRow = AdminManagerLeague & {
  createdLabel: string;
  /** The state in words: the round and its close, or the end of the season. */
  stateLabel: string;
};

const feedback = (result: LeagueListResult, message: (count: number) => string): ListFeedback =>
  result.error ? { error: messages.errors[result.error] } : { message: message(result.count ?? 0) };

const field =
  "min-h-11 min-w-0 rounded-xl border-2 border-border bg-background px-2.5 text-base focus-visible:border-primary focus-visible:outline-none";

const stateBadge = (league: ManagerLeagueRow) => (
  <span
    className={
      league.state.kind === "mercato"
        ? "rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-ink"
        : "rounded-full bg-muted px-2 py-0.5 text-xs font-bold"
    }
  >
    {league.stateLabel}
  </span>
);

const columns: ListColumn<ManagerLeagueRow>[] = [
  {
    key: "name",
    label: text.column.name,
    sort: (a, b) => a.name.localeCompare(b.name, "fr"),
    cell: (l) => <span className="break-words">{l.name}</span>,
  },
  { key: "owner", label: text.column.owner, cell: (l) => l.owner ?? text.noOwner },
  {
    key: "members",
    label: text.column.members,
    numeric: true,
    sort: (a, b) => a.memberCount - b.memberCount,
    cell: (l) => text.members(l.memberCount),
  },
  { key: "state", label: text.column.state, cell: stateBadge },
  {
    key: "created",
    label: text.column.created,
    sort: (a, b) => a.createdAt.localeCompare(b.createdAt),
    cell: (l) => l.createdLabel,
    hideOnCard: true,
  },
];

/** The back-office list of Manager leagues (#1213): state, participants, rename, delete. */
export function ManagerLeaguesAdmin({ leagues }: { leagues: ManagerLeagueRow[] }) {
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
      filters={[
        { key: "all", label: text.filter.all, test: () => true },
        { key: "waiting", label: text.filter.waiting, test: (l) => l.state.kind === "waiting" },
        { key: "mercato", label: text.filter.mercato, test: (l) => l.state.kind === "mercato" },
        { key: "season", label: text.filter.season, test: (l) => l.state.kind === "season" },
        { key: "over", label: text.filter.over, test: (l) => l.state.kind === "over" },
      ]}
      defaultFilter="all"
      bulkActions={[
        {
          key: "delete",
          label: text.removeMany,
          danger: true,
          confirm: (count) => ({
            title: text.removeTitle(count),
            body: text.removeBody,
            submit: text.removeSubmit,
          }),
          run: async (ids) => feedback(await deleteManagerLeaguesAction(ids), text.removedCount),
        },
      ]}
      renderDetail={(league, context) => (
        <ManagerLeagueSheet key={league.id} league={league} context={context} />
      )}
      pageSize={25}
    />
  );
}

function ManagerLeagueSheet({
  league,
  context,
}: {
  league: ManagerLeagueRow;
  context: DetailContext;
}) {
  const [members, setMembers] = useState<AdminManagerMember[] | "loading" | "error">("loading");
  const [version, setVersion] = useState(0);
  const [name, setName] = useState(league.name);
  useEffect(() => {
    let live = true;
    void managerMembersAction(league.id).then((result) => {
      if (live) setMembers(result.members ?? "error");
    });
    return () => {
      live = false;
    };
  }, [league.id, version]);

  const remove = () =>
    context.confirm(
      { title: text.removeTitle(1, league.name), body: text.removeBody, submit: text.removeSubmit },
      async () => {
        const result = await deleteManagerLeaguesAction([league.id]);
        if (!result.error) context.close();
        return feedback(result, text.removedCount);
      },
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {stateBadge(league)}
        <span>{text.created(league.createdLabel, league.owner ?? text.noOwner)}</span>
      </div>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-bold text-muted-foreground">{text.competitions}</h3>
        <p className="text-sm">
          {league.competitions.length ? league.competitions.join(" · ") : text.noCompetition}
        </p>
      </section>

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          context.confirm(
            {
              title: text.renameTitle(league.name, name.trim()),
              body: text.renameBody,
              submit: text.renameSubmit,
            },
            async () =>
              feedback(await renameManagerLeagueAction(league.id, name), () => text.renamed),
          );
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-bold">
          {text.renameLabel}
          <input
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={LEAGUE_NAME_MAX}
            required
            className={field}
          />
        </label>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 font-bold"
        >
          {text.rename}
        </button>
      </form>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-bold text-muted-foreground">{text.membersTitle}</h3>
        {members === "loading" ? (
          <p role="status" className="text-sm text-muted-foreground">
            {text.membersLoading}
          </p>
        ) : members === "error" ? (
          <p role="alert" className="text-sm text-accent-text">
            {messages.errors.LEAGUES_UNAVAILABLE}
          </p>
        ) : members.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.noMember}</p>
        ) : (
          <ul aria-label={text.membersTitle} className="flex flex-col gap-1">
            {members.map((member) => (
              <li key={member.userId} className="flex min-h-11 items-center gap-2 text-sm">
                <Bib number={String(member.bib.number)} band={member.bib.color} size="sm" />
                <span className="min-w-0 flex-1 break-words font-semibold">
                  {member.pseudo}
                  {member.isOwner && (
                    <span className="ml-2 text-xs font-bold text-muted-foreground">
                      {text.owner}
                    </span>
                  )}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {text.team(member.teamSize)} · {text.budget(member.budgetLeft)}
                  </span>
                </span>
                {(league.state.kind === "mercato" || league.state.kind === "season") && (
                  <Link
                    href={`/manager/${league.id}/remplacer?joueur=${encodeURIComponent(member.userId)}&retour=admin`}
                    aria-label={text.replaceMemberLabel(member.pseudo)}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border-2 border-border px-3 font-bold"
                  >
                    {text.replaceMember}
                  </Link>
                )}
                {!member.isOwner && (
                  <button
                    type="button"
                    aria-label={text.removeMember(member.pseudo)}
                    onClick={() =>
                      context.confirm(
                        {
                          title: text.removeMemberTitle(member.pseudo),
                          body: text.removeMemberBody,
                          submit: text.removeMemberSubmit,
                        },
                        async () => {
                          const result = await removeManagerMemberAction(league.id, member.userId);
                          setVersion((v) => v + 1);
                          return feedback(result, () => text.memberRemoved);
                        },
                      )
                    }
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-border font-bold text-accent-text"
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <button
        type="button"
        onClick={remove}
        className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 font-bold text-accent-text"
      >
        {text.remove}
      </button>
    </div>
  );
}
