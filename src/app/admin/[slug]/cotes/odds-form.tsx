"use client";

import { useActionState, useId, useState } from "react";
import { flushSync } from "react-dom";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { CountryFlag } from "@/components/athletes/country-flag";
import { firstInvalidOdds, type EventOdds } from "@/domain/odds";
import { OTHER_ATHLETE } from "@/domain/podium-draft";

import { saveOddsAction, type AdminActionState } from "../actions";

type Athlete = {
  athleteId: string;
  name: string;
  countryCode: string;
  pr: string | null;
  sb: string | null;
};
/** `suggested`: the odds come from the suggestion (#1212) and the admin has not changed them. */
type Row = Athlete & { odds: string; suggested: boolean };

const oddsField = (wrong: boolean) =>
  `min-h-11 w-full rounded-[10px] border-2 bg-background px-2 text-right font-mono text-[15px] font-bold ${
    wrong ? "border-primary" : "border-border"
  }`;

/** Athlete, PR, SB, odds, remove; `compact` (in the event checklist, #1302) leaves the PR out. */
const columns = (compact: boolean) =>
  compact
    ? "grid-cols-[minmax(0,1fr)_3.25rem_4.75rem_2.75rem]"
    : "grid-cols-[minmax(0,1fr)_3.25rem_3.25rem_4.75rem_2.75rem]";

/**
 * The admin picks athletes of the start list (as many as he wants) and types each one's odds, plus
 * another athlete's. Without saved odds, the suggested ones fill the form (#1212); saved odds are
 * never replaced by a suggestion unless the admin asks (« Appliquer les suggestions », #1302).
 * `from="event"`: the form sits in the event checklist, and saving goes back there.
 * `locked`: the saved odds, to read only.
 */
export function OddsForm({
  eventId,
  slug,
  startList,
  initial,
  suggestion,
  from,
  compact = false,
  locked = false,
}: {
  eventId: string;
  slug: string;
  startList: Athlete[];
  initial: EventOdds | null;
  suggestion: EventOdds | null;
  from?: "event";
  compact?: boolean;
  locked?: boolean;
}) {
  const [state, action] = useActionState<AdminActionState, FormData>(saveOddsAction, {});
  const start = initial ?? (locked ? null : suggestion);
  const rowsOf = (odds: EventOdds | null, suggested: boolean): Row[] =>
    (odds?.proposed ?? []).flatMap((p) => {
      const athlete = startList.find((a) => a.athleteId === p.athleteId);
      return athlete ? [{ ...athlete, odds: String(p.odds), suggested }] : [];
    });
  const [rows, setRows] = useState<Row[]>(rowsOf(start, !initial));
  const [other, setOther] = useState(start ? String(start.other) : "");
  const [otherSuggested, setOtherSuggested] = useState(!initial && !!suggestion);
  const suggestedOf = (athleteId: string) =>
    suggestion?.proposed.find((p) => p.athleteId === athleteId)?.odds;
  const suggestedMark = (
    <span className="block text-[11px] font-semibold text-muted-foreground">
      {messages.odds.suggested}
    </span>
  );
  const rest = startList.filter((a) => !rows.some((r) => r.athleteId === a.athleteId));
  // The line found wrong at the last try (athlete id or OTHER_ATHLETE), checked before sending.
  const [wrong, setWrong] = useState<string | null>(null);
  const wrongName =
    wrong === OTHER_ATHLETE ? messages.odds.other : rows.find((r) => r.athleteId === wrong)?.name;
  const marks = (a: Athlete) => (
    <>
      {!compact && (
        <span className="text-right font-game tabular-nums text-[13px]">{a.pr ?? "—"}</span>
      )}
      <span className="text-right font-game tabular-nums text-[13px]">{a.sb ?? "—"}</span>
    </>
  );
  const grid = columns(compact);
  const fieldId = useId();
  const withoutMark = (a: Athlete) => !a.pr && !a.sb;
  /** Adds the athlete, then brings the admin to the odds to fill: the list may be off the screen. */
  const propose = (a: Athlete) => {
    const odds = suggestedOf(a.athleteId);
    const row = {
      ...a,
      odds: odds === undefined ? "" : String(odds),
      suggested: odds !== undefined,
    };
    // At once: a phone opens its keyboard only for a focus given during the tap.
    flushSync(() => setRows([...rows, row]));
    const input = document.getElementById(`${fieldId}-${a.athleteId}`);
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center" });
  };

  return (
    <form
      action={action}
      onSubmit={(e) => {
        const found = firstInvalidOdds(
          rows.map((r) => ({ athleteId: r.athleteId, text: r.odds })),
          other,
        );
        setWrong(found);
        if (found || rows.length === 0) e.preventDefault();
      }}
      className="flex flex-col gap-4 px-4"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="slug" value={slug} />
      {from && <input type="hidden" name="from" value={from} />}
      <input
        type="hidden"
        name="startList"
        value={JSON.stringify(startList.map((a) => a.athleteId))}
      />
      <input
        type="hidden"
        name="odds"
        value={JSON.stringify({
          proposed: rows.map((r) => ({ athleteId: r.athleteId, odds: r.odds })),
          other,
        })}
      />

      <section aria-labelledby="proposed-title" className="flex flex-col gap-2">
        <h2
          id="proposed-title"
          className="flex justify-between text-sm font-boldr text-muted-foreground"
        >
          <span>{messages.odds.proposed}</span>
          <span className="font-game tabular-nums">{messages.odds.count(rows.length)}</span>
        </h2>
        <div
          aria-hidden="true"
          className={`grid ${grid} gap-1.5 px-2.5 text-sm font-bold text-muted-foreground`}
        >
          <span>{messages.odds.athlete}</span>
          {!compact && <span className="text-right">{messages.athlete.pr}</span>}
          <span className="text-right">{messages.athlete.sb}</span>
          <span className="text-right">{messages.odds.odds}</span>
          <span />
        </div>
        {rows.length === 0 && (
          <p className="rounded-card bg-muted p-4 text-sm">
            {locked ? messages.odds.noneLocked : messages.odds.none}
          </p>
        )}
        <ol className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <li
              key={r.athleteId}
              className={`grid min-h-14 ${grid} items-center gap-1.5 rounded-2xl border border-border bg-card py-1.5 pl-2.5`}
            >
              <span className="min-w-0 break-words text-sm font-bold">
                {r.name} <span className="font-medium text-muted-foreground">{r.countryCode}</span>
                {r.suggested && suggestedMark}
                {!locked && withoutMark(r) && (
                  <span className="block text-[13px] font-semibold text-muted-foreground">
                    {messages.odds.withoutMark}
                  </span>
                )}
              </span>
              {marks(r)}
              <input
                id={`${fieldId}-${r.athleteId}`}
                readOnly={locked}
                aria-label={messages.odds.oddsOf(r.name)}
                value={r.odds}
                onChange={(e) =>
                  setRows(
                    rows.map((o) =>
                      o.athleteId === r.athleteId
                        ? { ...o, odds: e.target.value, suggested: false }
                        : o,
                    ),
                  )
                }
                inputMode="decimal"
                aria-invalid={wrong === r.athleteId || undefined}
                className={oddsField(wrong === r.athleteId)}
              />
              {!locked && (
                <button
                  type="button"
                  aria-label={messages.odds.remove(r.name)}
                  onClick={() => setRows(rows.filter((o) => o.athleteId !== r.athleteId))}
                  className="grid size-11 place-items-center rounded-full text-muted-foreground"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
          {(!locked || initial) && (
            <li
              className={`grid min-h-14 ${grid} items-center gap-1.5 rounded-2xl border border-brand-soft bg-brand-soft py-1.5 pl-2.5 text-brand-ink`}
            >
              <span className="text-sm font-bold">
                {messages.odds.other}
                {otherSuggested && suggestedMark}
              </span>
              {!compact && <span />}
              <span />
              <input
                readOnly={locked}
                aria-label={messages.odds.otherOdds}
                value={other}
                onChange={(e) => {
                  setOther(e.target.value);
                  setOtherSuggested(false);
                }}
                inputMode="decimal"
                aria-invalid={wrong === OTHER_ATHLETE || undefined}
                className={oddsField(wrong === OTHER_ATHLETE)}
              />
              <span />
            </li>
          )}
        </ol>
      </section>

      <section aria-labelledby="rest-title" className="flex flex-col gap-1.5">
        <h2 id="rest-title" className="text-sm font-boldr text-muted-foreground">
          {messages.odds.rest}
        </h2>
        {rest.length === 0 ? (
          <p className="text-sm text-muted-foreground">{messages.odds.restEmpty}</p>
        ) : (
          <ul className="flex flex-col">
            {rest.map((a) => (
              <li
                key={a.athleteId}
                className="flex min-h-13 items-center gap-2.5 border-b border-border py-1 pl-1"
              >
                <span aria-hidden="true">
                  <CountryFlag code={a.countryCode} />
                </span>
                <span className="min-w-0 flex-1 break-words text-sm font-semibold">
                  {a.name}{" "}
                  <span className="font-medium text-muted-foreground">
                    {[
                      a.pr && messages.picker.personalBest(a.pr),
                      a.sb && messages.picker.seasonBest(a.sb),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {!locked && withoutMark(a) && (
                      <span className="block">{messages.odds.withoutMark}</span>
                    )}
                  </span>
                </span>
                {!locked && (
                  <button
                    type="button"
                    onClick={() => propose(a)}
                    className="min-h-11 rounded-full bg-brand-soft px-3.5 text-[13px] font-bold text-brand-ink"
                  >
                    {messages.odds.propose}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {!locked && <p className="text-sm text-muted-foreground">{messages.odds.rule}</p>}
      {wrongName ? (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.odds.invalid(wrongName)}
        </p>
      ) : null}
      {!wrongName && state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {suggestion && !locked && (
        <button
          type="button"
          onClick={() => {
            setRows(rowsOf(suggestion, true));
            setOther(String(suggestion.other));
            setOtherSuggested(true);
            setWrong(null);
          }}
          className="min-h-11 rounded-full bg-brand-soft px-4 text-sm font-bold text-brand-ink"
        >
          {messages.adminEvent.odds.apply}
        </button>
      )}
      {!locked && (
        <SubmitButton pendingLabel={messages.startList.saving}>{messages.odds.save}</SubmitButton>
      )}
    </form>
  );
}
