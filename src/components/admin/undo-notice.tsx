import { messages } from "@/app/messages.fr";

/** What the last action did, and the line of the Historique that undoes it, or why it failed. */
export type ActionNotice = { message: string; line?: string } | { error: string };

/** « Suspendu 7 jours. Annuler » (mock-up boards/1323), in place of a confirmation. */
export function UndoNotice({
  notice,
  pending,
  onUndo,
}: {
  notice: ActionNotice | null;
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
  const text = messages.adminPlayers.file.moderation;
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 text-sm font-semibold text-success-text">
      <p role="status" className="min-w-0 py-3 [overflow-wrap:anywhere]">
        {message}
      </p>
      {line && onUndo && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onUndo(line)}
          className="inline-flex min-h-11 shrink-0 items-center px-2 font-bold underline disabled:opacity-60"
        >
          {pending ? text.pending : text.undo}
        </button>
      )}
    </div>
  );
}
