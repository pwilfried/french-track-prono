"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { ConfirmDialog } from "@/components/admin/admin-list";
import { SanctionSheet } from "@/components/admin/sanction-sheet";
import {
  GAME_ACTION_BUTTON,
  GAME_DANGER_BUTTON,
  GAME_OUTLINE_BUTTON,
} from "@/components/game/game-buttons";
import type { SuspensionLength } from "@/domain/player-suspension";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";

import {
  deletePlayerAction,
  dismissPseudoReportsAction,
  liftSuspensionAction,
  replacePseudoAction,
  signPlayerOutAction,
  suspendPlayerAction,
  undoSanctionAction,
  type FileResult,
} from "../actions";

const players = messages.adminPlayers;
const text = players.file;
const mod = text.moderation;

type Target = { id: string; pseudo: string };
/** What the last action did, in place of a confirmation; `line` undoes it. */
type Notice = { message: string; line?: string } | { error: string };

/** One action at a time, and what it did or why it failed. */
function useFileAction() {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const run = (work: () => Promise<Notice>) =>
    start(async () => {
      setNotice(null);
      let next: Notice;
      try {
        next = await work();
      } catch (failure) {
        // The page the server sends the admin to, once the account is deleted.
        unstable_rethrow(failure);
        reportError(failure, "admin-player-file");
        next = { error: messages.adminList.failed };
      }
      setNotice(next);
    });
  return { pending, notice, setNotice, run };
}

const noticeOf = (result: FileResult, message: string): Notice =>
  result.error ? { error: messages.errors[result.error] } : { message, line: result.line };

const failed = (notice: Notice | null) => (notice && "error" in notice ? notice.error : null);

/** « Suspendu 7 jours. Annuler » (mock-up boards/1323), or why the action failed. */
function NoticeBanner({
  notice,
  pending,
  onUndo,
}: {
  notice: Notice | null;
  pending: boolean;
  onUndo?: (line: string) => void;
}) {
  if (!notice) return null;
  if ("error" in notice)
    return (
      <p
        role="alert"
        className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
      >
        {notice.error}
      </p>
    );
  const { line, message } = notice;
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 text-sm font-semibold text-success-text">
      <p role="status" className="py-3">
        {message}
      </p>
      {line && onUndo && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onUndo(line)}
          className="inline-flex min-h-11 shrink-0 items-center px-2 font-bold underline disabled:opacity-60"
        >
          {pending ? mod.pending : mod.undo}
        </button>
      )}
    </div>
  );
}

/** The actions of the tab « Modération » (#1324): what can be undone runs without a confirmation. */
export function ModerationActions({
  player,
  suspended,
  pseudoReported,
}: {
  player: Target;
  suspended: boolean;
  /** Reports on the pseudo wait (#2388): replaced, or nothing to blame. */
  pseudoReported: boolean;
}) {
  const { pending, notice, setNotice, run } = useFileAction();
  const [sheet, setSheet] = useState<"suspend" | "remove" | "rename" | null>(null);
  const open = (next: typeof sheet) => {
    setNotice(null);
    setSheet(next);
  };

  /** From a sheet: it closes once done, and stays with its error otherwise. */
  const send = (work: () => Promise<FileResult>, message: string) =>
    run(async () => {
      const next = noticeOf(await work(), message);
      if (!("error" in next)) setSheet(null);
      return next;
    });
  const sanction = {
    pseudo: player.pseudo,
    onClose: () => setSheet(null),
    pending,
    error: failed(notice),
  };

  return (
    <section aria-label={mod.actions} className="flex flex-col gap-3">
      {!sheet && (
        <NoticeBanner
          notice={notice}
          pending={pending}
          onUndo={(line) =>
            run(async () => {
              const { outcome } = await undoSanctionAction(line);
              return outcome === "undone"
                ? { message: mod.undone }
                : { error: messages.adminLog.undoOutcome[outcome] };
            })
          }
        />
      )}
      {pseudoReported && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => noticeOf(await dismissPseudoReportsAction(player.id), mod.dismissed))
          }
          className={GAME_OUTLINE_BUTTON}
        >
          {pending ? mod.pending : mod.dismissPseudo}
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => open("rename")}
          className={cn(GAME_OUTLINE_BUTTON, "leading-tight")}
        >
          {mod.rename}
        </button>
        {suspended ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => noticeOf(await liftSuspensionAction(player.id), mod.lifted))
            }
            className={GAME_OUTLINE_BUTTON}
          >
            {pending ? mod.pending : mod.lift}
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => open("suspend")}
            className={cn(GAME_ACTION_BUTTON, "text-base")}
          >
            {mod.suspend}
          </button>
        )}
        <Link
          href={`/admin/trophees/exclure?joueur=${player.id}&retour=fiche`}
          className={cn(GAME_OUTLINE_BUTTON, "text-center leading-tight")}
        >
          {mod.exclude}
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={() => open("remove")}
          className={cn(GAME_DANGER_BUTTON, "leading-tight")}
        >
          {mod.remove}
        </button>
      </div>

      <SanctionSheet
        kind="suspend"
        open={sheet === "suspend"}
        onSubmit={(reason, length: SuspensionLength) =>
          send(() => suspendPlayerAction(player.id, length, reason), mod.suspended[length])
        }
        {...sanction}
      />
      <SanctionSheet
        kind="rename"
        open={sheet === "rename"}
        onSubmit={(reason) => send(() => replacePseudoAction(player.id, reason), mod.renamed)}
        {...sanction}
      />
      <SanctionSheet
        kind="remove"
        open={sheet === "remove"}
        onSubmit={(reason) => send(() => deletePlayerAction(player.id, reason), "")}
        {...sanction}
      />
    </section>
  );
}

/** « Compte volé ? » (#2381), in the tab « Support »: asked first, it cannot be undone. */
export function StolenAccount({ player }: { player: Target }) {
  const { pending, notice, run } = useFileAction();
  const [asking, setAsking] = useState(false);
  return (
    <section
      aria-labelledby="stolen"
      className="flex flex-col gap-3 rounded-2xl border border-border p-3.5"
    >
      <h2 id="stolen" className="font-game text-2xl leading-none font-black uppercase">
        {players.stolenTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{players.stolenHelp}</p>
      <NoticeBanner notice={notice} pending={pending} />
      <button
        type="button"
        disabled={pending}
        onClick={() => setAsking(true)}
        className={GAME_OUTLINE_BUTTON}
      >
        {pending ? mod.pending : players.signOutSubmit}
      </button>
      <ConfirmDialog
        pending={
          asking
            ? {
                title: players.signOutConfirmTitle(player.pseudo),
                body: players.signOutConfirmBody,
                submit: players.signOutSubmit,
              }
            : null
        }
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          run(async () => noticeOf(await signPlayerOutAction(player.id), players.signedOut));
        }}
      />
    </section>
  );
}
