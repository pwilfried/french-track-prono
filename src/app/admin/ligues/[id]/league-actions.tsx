"use client";

import Link from "next/link";
import { useState } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { ConfirmDialog, type ListConfirm } from "@/components/admin/admin-list";
import { LeagueHandover, type Handover } from "@/components/admin/league-handover";
import { OfficialSwitch } from "@/components/admin/official-switch";
import { UndoNotice, type ActionNotice } from "@/components/admin/undo-notice";
import { useAdminAction, useUndoExpiry } from "@/components/admin/use-admin-action";
import { Bib } from "@/components/game/bib";
import {
  GAME_ACTION_BUTTON,
  GAME_DANGER_BUTTON,
  GAME_OUTLINE_BUTTON,
} from "@/components/game/game-buttons";
import { Cross } from "@/components/game/icons";
import { SECTION_TITLE } from "@/components/game/section-title";
import type { Bib as BibData } from "@/domain/bib";
import { LEAGUE_NAME_MAX } from "@/domain/league";
import { cn } from "@/lib/utils";

import {
  deleteLeagueAction,
  removeMemberAction,
  renameLeagueAction,
  setLeagueAdminAction,
  setLeagueClosedAction,
  setOfficialLeagueAction,
  undoFileAction,
} from "../actions";

const text = messages.adminLeagues.file;
const CONTEXT = "admin-league-file";

const noticeOf = (error: ErrorCode | undefined, message: string, line?: string): ActionNotice =>
  error ? { error: messages.errors[error] } : { message, line };

/** « Annuler » an action of the file; `done`: what it says once undone. */
async function undone(line: string, done: string): Promise<ActionNotice> {
  const { outcome, error } = await undoFileAction(line);
  return outcome && outcome !== "undone"
    ? { error: messages.adminLog.undoOutcome[outcome] }
    : noticeOf(error, done);
}

/** A new admin in one tap, then « Annuler » for ten seconds in place of a confirmation. */
export function LeagueHandoverPanel({
  leagueId,
  handover,
}: {
  leagueId: string;
  /** Null once the league has an active admin: the message of the action stays. */
  handover: Handover | null;
}) {
  const { pending, notice, setNotice, run } = useAdminAction(CONTEXT);
  useUndoExpiry(notice, setNotice);
  if (!handover && !notice) return null;
  return (
    <div className="flex flex-col gap-3">
      <UndoNotice
        notice={notice}
        pending={pending}
        onUndo={(line) => run(() => undone(line, text.handover.undone))}
      />
      {handover && (
        <LeagueHandover
          handover={handover}
          pending={pending}
          onName={(heir) =>
            run(async () => {
              const { error, line } = await setLeagueAdminAction(leagueId, heir.id);
              return noticeOf(error, text.handover.done(heir.pseudo), line);
            })
          }
        />
      )}
    </div>
  );
}

/** The official league in one tap (#1327), then « Annuler » for ten seconds. */
export function OfficialLeaguePanel({
  leagueId,
  official,
  asPlayer,
}: {
  leagueId: string;
  official: boolean;
  /** The admin sees the card in « Découvrir »: not once they are a member. */
  asPlayer: boolean;
}) {
  const { pending, notice, setNotice, run } = useAdminAction(CONTEXT);
  useUndoExpiry(notice, setNotice);
  return (
    <div className="flex flex-col gap-3">
      <OfficialSwitch
        official={official}
        asPlayer={asPlayer}
        pending={pending}
        onSwitch={(on) =>
          run(async () => {
            const { error, line, former } = await setOfficialLeagueAction(leagueId, on);
            return noticeOf(error, on ? text.official.on(former ?? null) : text.official.off, line);
          })
        }
      />
      <UndoNotice
        notice={notice}
        pending={pending}
        onUndo={(line) => run(() => undone(line, text.official.undone))}
      />
    </div>
  );
}

export type MemberRow = {
  id: string;
  pseudo: string;
  bib: BibData;
  isAdmin: boolean;
  /** Null for a member excluded from the ranking (#1316). */
  rank: number | null;
  points: number;
  /** « admin de la ligue, actif il y a 52 j ». */
  detail: string;
};

/** The lines shown before « Voir n de plus ». */
const FIRST_MEMBERS = 10;

/** The members in the order of the ranking, with their latest activity; each one opens their file. */
export function LeagueMembers({ leagueId, members }: { leagueId: string; members: MemberRow[] }) {
  const { pending, notice, run } = useAdminAction(CONTEXT);
  const [leaving, setLeaving] = useState<MemberRow | null>(null);
  const rest = members.slice(FIRST_MEMBERS);
  const row = (member: MemberRow) => (
    <li key={member.id} className="flex min-h-13 items-center gap-2 py-1.5 pr-1.5 pl-3">
      <span className="w-8 shrink-0 font-game text-lg font-bold tabular-nums text-muted-foreground">
        {member.rank !== null && text.rank(member.rank)}
      </span>
      <Bib number={String(member.bib.number)} band={member.bib.color} size="sm" />
      {/* Under 390 px the points go under the pseudo: beside it, they leave it 7 letters. */}
      <div className="flex min-w-0 flex-1 flex-col min-[390px]:flex-row min-[390px]:items-center min-[390px]:gap-2">
        <Link
          href={`/admin/joueurs/${member.id}`}
          className="flex min-h-11 min-w-0 flex-col justify-center [overflow-wrap:anywhere] min-[390px]:flex-1"
        >
          <span className="font-semibold">{member.pseudo}</span>
          <span className="text-sm text-muted-foreground">{member.detail}</span>
        </Link>
        <span
          className={cn(
            "shrink-0",
            member.rank === null
              ? "text-sm min-[390px]:max-w-20 min-[390px]:text-right"
              : "font-game text-lg font-bold tabular-nums text-gold-ink",
          )}
        >
          {member.rank === null ? text.excluded : text.points(member.points)}
        </span>
      </div>
      {member.isAdmin ? (
        <span aria-hidden="true" className="w-11 shrink-0" />
      ) : (
        <button
          type="button"
          disabled={pending}
          aria-label={text.removeMember(member.pseudo)}
          onClick={() => setLeaving(member)}
          className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground disabled:opacity-60"
        >
          <Cross className="size-4.5" />
        </button>
      )}
    </li>
  );
  return (
    <section aria-labelledby="members" className="flex flex-col gap-2">
      <h2 id="members" className={SECTION_TITLE}>
        {text.membersTitle}
      </h2>
      <UndoNotice notice={notice} pending={pending} />
      <div className="overflow-hidden rounded-2xl bg-card">
        <ol aria-label={text.membersTitle} className="divide-y divide-border">
          {members.slice(0, FIRST_MEMBERS).map(row)}
        </ol>
        {rest.length > 0 && (
          <details className="group border-t border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center font-bold group-open:hidden">
              {text.more(rest.length)}
            </summary>
            <ol start={FIRST_MEMBERS + 1} className="divide-y divide-border">
              {rest.map(row)}
            </ol>
          </details>
        )}
      </div>
      <ConfirmDialog
        pending={
          leaving && {
            title: text.removeMemberTitle(leaving.pseudo),
            body: text.removeMemberBody,
            submit: text.removeMemberSubmit,
          }
        }
        onCancel={() => setLeaving(null)}
        onConfirm={() => {
          const member = leaving;
          setLeaving(null);
          if (!member) return;
          run(async () => {
            const { error } = await removeMemberAction(leagueId, member.id);
            return noticeOf(error, text.memberRemoved);
          });
        }}
      />
    </section>
  );
}

/** Rename, close or open again, delete: what does not undo in one tap asks first. */
export function LeagueActions({
  league,
}: {
  league: { id: string; name: string; closed: boolean };
}) {
  const { pending, notice, run } = useAdminAction(CONTEXT);
  const [renaming, setRenaming] = useState(false);
  const [asking, setAsking] = useState<"closure" | "remove" | null>(null);
  const { closed } = league;
  const confirms: Record<"closure" | "remove", ListConfirm> = {
    closure: closed
      ? {
          title: text.reopenTitle(league.name),
          body: text.reopenBody,
          submit: text.reopenSubmit,
        }
      : { title: text.closeTitle(league.name), body: text.closeBody, submit: text.closeSubmit },
    remove: {
      title: messages.adminLeagues.removeTitle(1, league.name),
      body: messages.adminLeagues.removeBody,
      submit: messages.adminLeagues.removeSubmit,
    },
  };
  return (
    <section aria-label={text.actions} className="flex flex-col gap-3">
      <UndoNotice notice={notice} pending={pending} />
      {renaming && (
        <form
          className="flex flex-col gap-2 rounded-2xl bg-card p-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get("name") ?? "");
            run(async () => {
              const { error } = await renameLeagueAction(league.id, name);
              if (!error) setRenaming(false);
              return noticeOf(error, text.renamed);
            });
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-bold">
            {text.renameLabel}
            <input
              name="name"
              defaultValue={league.name}
              maxLength={LEAGUE_NAME_MAX}
              required
              className="min-h-11 rounded-xl border-2 border-border bg-background px-2.5 text-base focus-visible:border-primary focus-visible:outline-none"
            />
          </label>
          <button type="submit" disabled={pending} className={cn(GAME_ACTION_BUTTON, "text-base")}>
            {pending ? text.pending : text.renameSubmit}
          </button>
        </form>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={pending}
          aria-expanded={renaming}
          onClick={() => setRenaming((open) => !open)}
          className={GAME_OUTLINE_BUTTON}
        >
          {text.rename}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setAsking("closure")}
          className={cn(GAME_OUTLINE_BUTTON, "leading-tight")}
        >
          {closed ? text.reopen : text.close}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setAsking("remove")}
          className={cn(GAME_DANGER_BUTTON, "col-span-2")}
        >
          {text.remove}
        </button>
      </div>
      <ConfirmDialog
        pending={asking && confirms[asking]}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          const action = asking;
          setAsking(null);
          run(async () => {
            if (action === "remove") {
              const { error } = await deleteLeagueAction(league.id);
              return noticeOf(error, "");
            }
            const { error } = await setLeagueClosedAction(league.id, !closed);
            return noticeOf(error, closed ? text.reopened : text.closed);
          });
        }}
      />
    </section>
  );
}
