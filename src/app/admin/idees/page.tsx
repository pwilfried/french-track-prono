import type { ErrorCode } from "@/application/errors";
import { getSuggestionInbox, type InboxSuggestion } from "@/application/suggestions";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { SuggestionStatusChip } from "@/components/suggestions/suggestion-status";
import {
  SUGGESTION_KINDS,
  SUGGESTION_REPLY_MAX,
  SUGGESTION_STATUSES,
  isSuggestionKind,
  isSuggestionStatus,
} from "@/domain/suggestion";
import { createSupabaseSuggestionRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { reviewSuggestionAction } from "./actions";

const text = messages.adminSuggestions;
const kinds = messages.suggestions.kind;
const statuses = messages.suggestions.status;
const FIELD =
  "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base focus-visible:border-ring focus-visible:outline-none";
const LABEL = "text-sm font-bold text-muted-foreground";

/** One suggestion: who, what, when, the text as plain text, and the status form. */
function Card({
  suggestion: s,
  now,
  filters,
}: {
  suggestion: InboxSuggestion;
  now: Date;
  filters: { type?: string; statut?: string };
}) {
  return (
    <li className="flex flex-col gap-3 rounded-card border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words">
          <strong>{s.pseudo ?? text.unknownAuthor}</strong>
          <span className="text-muted-foreground"> · {kinds[s.kind]}</span>
        </p>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {text.age(s.createdAt, now)}
          <SuggestionStatusChip status={s.status} />
        </span>
      </div>
      {/* Plain text, never HTML: React escapes it, and no link is made clickable. */}
      <p className="whitespace-pre-line break-words">{s.text}</p>
      {s.page && (
        <p className="break-all font-game tabular-nums text-xs text-muted-foreground">
          {text.page(s.page)}
        </p>
      )}
      <form action={reviewSuggestionAction} className="flex flex-col gap-2">
        <input type="hidden" name="id" value={s.id} />
        {filters.type && <input type="hidden" name="type" value={filters.type} />}
        {filters.statut && <input type="hidden" name="statut" value={filters.statut} />}
        <div className="flex items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className={LABEL}>{text.newStatus}</span>
            <select name="status" defaultValue={s.status} className={FIELD}>
              {SUGGESTION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statuses[status]}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton
            pendingLabel={text.saving}
            className="w-auto shrink-0"
            ariaLabel={`${text.save} : ${s.pseudo ?? text.unknownAuthor}, ${text.age(s.createdAt, now)}`}
          >
            {text.save}
          </SubmitButton>
        </div>
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{text.reply}</span>
          <input
            name="reply"
            defaultValue={s.reply ?? ""}
            maxLength={SUGGESTION_REPLY_MAX}
            className={FIELD}
          />
        </label>
      </form>
    </li>
  );
}

/** « 📬 Boîte à idées » (#1349): the players' suggestions, filtered by kind and status. */
export default async function SuggestionInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; statut?: string; enregistre?: string; erreur?: string }>;
}) {
  const { client } = await adminOnly();
  const params = await searchParams;
  const kind = params.type && isSuggestionKind(params.type) ? params.type : undefined;
  const status = params.statut && isSuggestionStatus(params.statut) ? params.statut : undefined;
  const inbox = await readOr(
    "suggestion inbox",
    getSuggestionInbox({ suggestions: createSupabaseSuggestionRepository(client) }).execute({
      kind,
      status,
    }),
    null,
  );
  const error =
    params.erreur && params.erreur in messages.errors
      ? messages.errors[params.erreur as ErrorCode]
      : null;
  const now = new Date();

  return (
    <AdminShell title={text.title} section="ideas" wide>
      {inbox === null || inbox === "not_admin" ? (
        <ErrorNotice retryHref="/admin/idees" message={messages.errors.SUGGESTIONS_UNAVAILABLE} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-nuit px-4 py-3 text-white">
            <span className="font-bold">{text.shown(inbox.suggestions.length)}</span>
            <span className="rounded-full bg-secondary px-3 py-1 font-game tabular-nums text-sm font-bold text-nuit">
              {text.todo(inbox.todo)}
            </span>
          </div>

          <form
            method="get"
            aria-label={text.filters}
            className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
          >
            <label className="flex min-w-0 flex-col gap-1">
              <span className={LABEL}>{text.kind}</span>
              <select name="type" defaultValue={kind ?? ""} className={FIELD}>
                <option value="">{text.allKinds}</option>
                {SUGGESTION_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {kinds[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className={LABEL}>{text.status}</span>
              <select name="statut" defaultValue={status ?? ""} className={FIELD}>
                <option value="">{text.allStatuses}</option>
                {SUGGESTION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {text.statusOption(statuses[s], inbox.counts[s])}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-full bg-brand px-4 font-bold text-brand-foreground"
            >
              {text.apply}
            </button>
          </form>

          {error ? (
            <p
              id="notice"
              role="alert"
              className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
            >
              {error}
            </p>
          ) : (
            params.enregistre && (
              // At the top: under a status filter, the suggestion saved may have left the list.
              <p
                id="notice"
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {text.saved}
              </p>
            )
          )}

          {inbox.suggestions.length === 0 ? (
            <p className="rounded-card border border-border bg-card p-4 text-muted-foreground">
              {text.empty}
            </p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {inbox.suggestions.map((s) => (
                <Card
                  key={s.id}
                  suggestion={s}
                  now={now}
                  filters={{ type: kind, statut: status }}
                />
              ))}
            </ul>
          )}

          <p className="text-sm text-muted-foreground">{text.footnote}</p>
        </>
      )}
    </AdminShell>
  );
}
