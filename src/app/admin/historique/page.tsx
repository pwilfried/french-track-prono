import Link from "next/link";

import { FilterChips } from "@/components/ui/filter-chips";

import type { ErrorCode } from "@/application/errors";
import { UseCaseError } from "@/application/errors";
import {
  listAdminActions,
  type AdminAction,
  type AdminLogFilter,
  type UndoOutcome,
} from "@/application/list-admin-actions";
import { SubmitButton } from "@/components/account/submit-button";
import { LostAthlete } from "@/components/admin/lost-athlete";
import { ErrorNotice } from "@/components/error-notice";
import { answerText } from "@/components/pentathlon/answer-text";
import { Lock } from "@/components/game/icons";
import { buttonVariants } from "@/components/ui/button";
import {
  ADMIN_LOG_CATEGORIES,
  canUndo,
  categoryOf,
  changesOf,
  isAdminLogCategory,
} from "@/domain/admin-log";
import { TIME_ZONE } from "@/domain/competition";
import { selectionChanges } from "@/domain/national-selection";
import type { PentathlonAnswerType } from "@/domain/pentathlon";
import { createSupabaseAdminLogRepository } from "@/infra";
import { cn } from "@/lib/utils";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { undoAdminActionAction } from "./actions";

const text = messages.adminLog;

type Search = {
  type?: string;
  admin?: string;
  depuis?: string;
  annule?: string;
  erreur?: string;
};

/** Only well-formed values reach the query: an id is a UUID, a date is YYYY-MM-DD. */
function filterOf(search: Search): AdminLogFilter {
  const uuid = /^[0-9a-f-]{36}$/i;
  return {
    category: search.type && isAdminLogCategory(search.type) ? search.type : undefined,
    adminId: search.admin && uuid.test(search.admin) ? search.admin : undefined,
    since: search.depuis && /^\d{4}-\d{2}-\d{2}$/.test(search.depuis) ? search.depuis : undefined,
  };
}

/** The query string of a filter, without the empty values. */
function queryOf(filter: AdminLogFilter): string {
  const query = new URLSearchParams();
  if (filter.category) query.set("type", filter.category);
  if (filter.adminId) query.set("admin", filter.adminId);
  if (filter.since) query.set("depuis", filter.since);
  const value = query.toString();
  return value ? `?${value}` : "";
}

/** The right answers of a pentathlon question, whose field is « 2_country » (#2340). */
function rightAnswersText(field: string, value: string): string {
  const answerType = field.slice(field.indexOf("_") + 1) as PentathlonAnswerType;
  // A choice is free text, which may hold a comma; an athlete is already a name.
  if (answerType === "choice" || answerType === "athlete") return value;
  return value
    .split(", ")
    .map((answer) => answerText({ answerType }, answer) ?? answer)
    .join(", ");
}

/** How a value before or after reads: a joker is on or off, a list is counted. */
function valueOf(action: AdminAction, field: string, value: unknown): string {
  if (value === undefined || value === null) return text.none;
  if (action.kind === "set_pentathlon_answer") return rightAnswersText(field, String(value));
  if (field === "hidden") return value ? text.hidden : text.shown;
  if (typeof value === "boolean") return value ? text.yes : text.no;
  if (action.kind === "set_rule" && typeof value === "number") {
    return messages.scale.value(field, value);
  }
  if (action.kind === "set_tolerance") return String(value).replace(".", ",");
  if (field === "suspension") return text.suspension[String(value)] ?? String(value);
  if (typeof value === "number" || typeof value === "string") return String(value);
  return "";
}

function fieldName(action: AdminAction, field: string): string {
  if (action.kind === "set_rule") return messages.scale.short[field] ?? field;
  if (action.kind === "set_tolerance") {
    const dot = field.lastIndexOf(".");
    return text.disciplineRule(field.slice(0, dot), field.slice(dot + 1));
  }
  if (action.kind === "set_pentathlon_answer") return text.pentathlonAnswer(field.split("_")[0]!);
  if (JOKER_KINDS.includes(action.kind)) {
    const names: Record<string, string> = {
      ...messages.leagueJokers.name,
      ...messages.managerJokers.name,
    };
    return names[field] ?? field;
  }
  return text.field[field.split(".").at(-1)!] ?? field;
}

const SHOWN_CHANGES = 3;
const SHOWN_NAMES = 5;

/** The names of a real selection before or after a publication (#2343). */
const selectedNames = (values: AdminAction["before"]) =>
  Array.isArray(values?.athletes) ? values.athletes.map(String) : [];

/** « 2 athlètes en plus : Inès Moreau, Elsa Garnier », and who is out. */
function selectionDetail(action: AdminAction): string[] {
  const { added, removed } = selectionChanges(
    selectedNames(action.before),
    selectedNames(action.after),
  );
  return [[added, text.selected] as const, [removed, text.unselected] as const].flatMap(
    ([names, say]) =>
      names.length > 0
        ? [say(names.slice(0, SHOWN_NAMES), Math.max(0, names.length - SHOWN_NAMES))]
        : [],
  );
}

/** The kinds whose values are the jokers they touch, by kind of joker (#1299, #2378). */
const JOKER_KINDS: readonly string[] = [
  "set_joker",
  "cut_joker",
  "cancel_joker_cut",
  "restore_joker",
];

/** « mauvaise place 3 → 4 · coup de flair 5 → 0 », or the size of what was written. */
function detailOf(action: AdminAction): string[] {
  if (action.merged) {
    const { name, into, intoCountry, lost } = action.merged;
    return [
      text.merge.detail(
        text.merge.who(name, lost?.countryCode ?? null),
        text.merge.who(into, intoCountry),
      ),
    ];
  }
  // Cancelled in time: the joker never left, nothing changed but its name is worth telling.
  if (action.kind === "cancel_joker_cut") {
    return Object.keys(action.after ?? {}).map((joker) => fieldName(action, joker));
  }
  const changes = changesOf(action.before, action.after);
  if (changes.length === 0) {
    const size = text.size(action.kind, action.size);
    return size ? [size] : [];
  }
  const parts = changes.slice(0, SHOWN_CHANGES).flatMap((c) => {
    if (action.kind === "set_national_selection" && c.field === "athletes") {
      return selectionDetail(action);
    }
    const name = fieldName(action, c.field);
    const before = valueOf(action, c.field, c.before);
    const after = valueOf(action, c.field, c.after);
    return before && after ? text.change(name, before, after) : text.changed(name);
  });
  if (changes.length > SHOWN_CHANGES) parts.push(text.more(changes.length - SHOWN_CHANGES));
  return parts;
}

const field = "min-h-11 w-full rounded-xl border-2 border-border bg-card px-3 text-base";

export default async function AdminLogPage({ searchParams }: { searchParams: Promise<Search> }) {
  // The admin check first: it reads the session, so the page is never built ahead.
  const { client } = await adminOnly();
  const search = await searchParams;
  const filter = filterOf(search);
  let page;
  try {
    page = await listAdminActions({ log: createSupabaseAdminLogRepository(client) }).execute({
      filter,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    page = "error" as const;
  }
  const time = new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
  const day = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  });
  const undone = search.annule as UndoOutcome | undefined;
  const failure =
    undone && undone !== "undone" && undone in text.undoOutcome
      ? text.undoOutcome[undone]
      : search.erreur && search.erreur in messages.errors
        ? messages.errors[search.erreur as ErrorCode]
        : null;

  return (
    <AdminShell title={text.title} section="history">
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      {page === "error" ? (
        <ErrorNotice
          retryHref="/admin/historique"
          message={messages.errors.ADMIN_LOG_UNAVAILABLE}
        />
      ) : (
        <>
          <FilterChips
            label={text.categories}
            selected={filter.category ?? "all"}
            hrefOf={(id) =>
              `/admin/historique${queryOf({ ...filter, category: ADMIN_LOG_CATEGORIES.find((c) => c === id) })}`
            }
            chips={[undefined, ...ADMIN_LOG_CATEGORIES].map((category) => ({
              id: category ?? "all",
              label: text.category[category ?? "all"],
            }))}
          />
          <form
            method="get"
            aria-label={text.filters}
            className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
          >
            {filter.category && <input type="hidden" name="type" value={filter.category} />}
            <div className="grid grid-cols-2 gap-3">
              <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
                {text.admin}
                <select name="admin" defaultValue={filter.adminId ?? ""} className={field}>
                  <option value="">{text.allAdmins}</option>
                  {page.admins.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.pseudo}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
                {text.since}
                <input
                  type="date"
                  name="depuis"
                  defaultValue={filter.since ?? ""}
                  className={field}
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={`${buttonVariants({})} flex-1`}>
                {text.apply}
              </button>
              <Link
                href={`/admin/historique${queryOf({ category: filter.category })}`}
                className={`${buttonVariants({ variant: "muted" })} flex-1`}
              >
                {text.clear}
              </Link>
            </div>
          </form>
          {failure ? (
            <p
              id="notice"
              role="alert"
              className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
            >
              {failure}
            </p>
          ) : (
            undone === "undone" && (
              <p
                id="notice"
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {text.undoDone}
              </p>
            )
          )}
          {page.actions.length === 0 ? (
            <p className="rounded-card bg-muted p-4">{text.empty}</p>
          ) : (
            <ol aria-label={text.lines} className="flex flex-col">
              {page.actions.map((a, index) => {
                const date = day.format(new Date(a.at));
                const firstOfDay =
                  index === 0 || day.format(new Date(page.actions[index - 1]!.at)) !== date;
                const security = categoryOf(a.kind) === "security";
                const detail = detailOf(a);
                return (
                  <li key={a.id} className="flex flex-col">
                    {firstOfDay && (
                      <h2 className="pb-1 pt-4 text-sm font-bold text-muted-foreground first-letter:uppercase">
                        {date}
                      </h2>
                    )}
                    <div
                      className={cn(
                        "flex items-start gap-3 border-b border-border px-2 py-3",
                        security && "rounded-xl border-transparent bg-brand-soft",
                      )}
                    >
                      <time
                        dateTime={a.at}
                        className="w-11 shrink-0 pt-0.5 font-game tabular-nums text-sm tabular-nums text-muted-foreground"
                      >
                        {time.format(new Date(a.at))}
                      </time>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="break-words font-bold">
                          {security && (
                            <span
                              role="img"
                              aria-label={text.security}
                              className="mr-1 inline-flex align-[-2px]"
                            >
                              <Lock />
                            </span>
                          )}
                          {a.undoes && `${text.undoes} · `}
                          {a.merged ? text.merge.title : text.kind[a.kind]}
                          {a.undoneBy && (
                            <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                              {text.undone}
                            </span>
                          )}
                        </span>
                        <span className="break-words text-sm text-muted-foreground">
                          {text.by(a.admin?.pseudo ?? null)}
                          {a.event && (
                            <>
                              {" · "}
                              <Link
                                href={`/admin/${a.event.slug}`}
                                className="font-semibold text-foreground underline"
                              >
                                {messages.events.name(a.event.discipline, a.event.gender)}
                              </Link>
                            </>
                          )}
                          {detail.map((part) => ` · ${part}`)}
                          {a.reason && ` · ${text.reason(a.reason)}`}
                        </span>
                        {a.merged?.lost && (
                          <LostAthlete name={a.merged.name} lost={a.merged.lost} />
                        )}
                      </div>
                      {canUndo(a) && (
                        <form action={undoAdminActionAction} className="shrink-0">
                          <input type="hidden" name="id" value={a.id} />
                          {filter.category && (
                            <input type="hidden" name="type" value={filter.category} />
                          )}
                          {filter.adminId && (
                            <input type="hidden" name="admin" value={filter.adminId} />
                          )}
                          {filter.since && (
                            <input type="hidden" name="depuis" value={filter.since} />
                          )}
                          <SubmitButton
                            variant="outline"
                            pendingLabel={text.undoing}
                            className="w-auto px-3"
                            ariaLabel={text.undoOne(text.kind[a.kind], time.format(new Date(a.at)))}
                          >
                            {text.undo}
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </AdminShell>
  );
}
