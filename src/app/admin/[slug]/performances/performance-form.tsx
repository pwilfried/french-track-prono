"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { FinishedSeasons } from "@/components/admin/finished-seasons";
import { IncompletePodium } from "@/components/admin/incomplete-podium";
import { PlacesToEnter } from "@/components/admin/places-to-enter";
import { RecordGaps } from "@/components/admin/record-gaps";
import { buttonVariants } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { MarkUnit } from "@/domain/discipline";
import { CountryFlag } from "@/components/athletes/country-flag";
import { MedalDot } from "@/components/game/medal-dot";
import { readMark, type MarkRange } from "@/domain/mark-range";
import {
  PERFORMANCE_STATUSES,
  RECORD_FLAGS,
  type Performance,
  type PerformanceStatus,
  type RecordFlag,
} from "@/domain/performance";
import { matchResults, parseResultsTable, type ResultRow } from "@/domain/result-import";
import { missingPlaces, type PlacesToEnter as AskedPlaces } from "@/domain/result-places";

import { savePerformancesAction, type SheetActionState } from "./actions";

/** An athlete of the start list, and what the admin entered for them ("" = nothing yet). */
export type PerformanceRow = {
  athleteId: string;
  name: string;
  countryCode: string;
  linedUp: boolean;
  status: PerformanceStatus | "";
  place: string;
  mark: string;
  records: RecordFlag[];
};

const t = messages.performances;

/**
 * The results sheet of an event (#665): one card per athlete of the start list, those lined up in
 * a Manager league first: status (finished, DNS, DNF, DQ, or not entered), place, mark and records.
 * Typing a place or a mark marks the athlete as finished; an athlete left « not entered » has no
 * line. Places 1 to 3 make the podium of the predictions; they are all it needs without a Manager
 * league on the competition (`manager` false) nor a game counting more `places` (#3027), whose
 * missing ones are said above the list and again in the check. Nothing is sent before a check
 * (#1303): the podium and what it would give, computed without writing, then « Envoyer » or
 * « Corriger ».
 */
export function PerformanceForm({
  eventId,
  slug,
  manager,
  places,
  unit,
  range,
  cancelHref,
  initial,
}: {
  eventId: string;
  slug: string;
  manager: boolean;
  places: AskedPlaces | null;
  /** How the discipline measures a mark: an implausible one is flagged as soon as it is typed. */
  unit: MarkUnit;
  range?: MarkRange;
  /** Where the final is cancelled when nobody is ranked (#2382); null once it has a result. */
  cancelHref: string | null;
  initial: PerformanceRow[];
}) {
  const [state, action] = useActionState<SheetActionState, FormData>(savePerformancesAction, {});
  const [rows, setRows] = useState<PerformanceRow[]>(initial);
  // The check opens over the sheet each time it comes back; « Corriger » closes it.
  const [checked, setChecked] = useState(state);
  const [reviewing, setReviewing] = useState(false);
  if (state !== checked) {
    setChecked(state);
    setReviewing(!!state.preview);
  }
  // Once the admin confirms the out-of-range marks (#702), the box stays for the sending.
  const [confirmed, setConfirmed] = useState(false);
  const [pasted, setPasted] = useState("");
  const [report, setReport] = useState<{ matched: number; unmatched: ResultRow[] } | null>(null);
  const missing = rows.filter((r) => r.linedUp && r.status === "").length;

  // Pre-fills the sheet from a pasted World Athletics table (#666); nothing is saved yet.
  const prefill = () => {
    const { lines, unmatched } = matchResults(parseResultsTable(pasted), rows);
    setRows(
      rows.map((r) => {
        const line = lines.find((l) => l.athleteId === r.athleteId);
        return line
          ? {
              ...r,
              status: line.status,
              place: line.place === null ? "" : String(line.place),
              mark: line.mark ?? "",
              records: line.records,
            }
          : r;
      }),
    );
    setReport({ matched: lines.length, unmatched });
  };

  // Typed or pasted from World Athletics, a mark out of the usual range is flagged (#702).
  const outOfRange = (r: PerformanceRow) =>
    range !== undefined &&
    r.status === "ok" &&
    r.mark.trim() !== "" &&
    readMark(r.mark, unit, range) === "out_of_range";

  const update = (athleteId: string, change: Partial<PerformanceRow>) =>
    setRows(rows.map((r) => (r.athleteId === athleteId ? { ...r, ...change } : r)));

  const lines = rows.flatMap(({ athleteId, status, place, mark, records }): Performance[] => {
    if (status === "") return [];
    if (status !== "ok") return [{ athleteId, status, place: null, mark: null, records: [] }];
    return [
      { athleteId, status, place: place.trim() === "" ? null : Number(place), mark, records },
    ];
  });
  const placesMissing = places ? missingPlaces(lines, rows.length, places.places) : [];

  return (
    <form action={action} className="flex flex-col gap-4 px-4">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />

      {rows.length > 0 && (
        <details className="rounded-card border border-border bg-card p-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
            {t.paste.title}
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">{t.paste.hint}</p>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
              {t.paste.label}
              <textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={6}
                className="rounded-xl border-2 border-border bg-background p-2 font-mono text-sm text-foreground"
              />
            </label>
            <button
              type="button"
              onClick={prefill}
              disabled={pasted.trim() === ""}
              className="min-h-11 rounded-xl border-2 border-brand px-4 font-semibold text-brand disabled:opacity-50 dark:border-secondary dark:text-secondary"
            >
              {t.paste.apply}
            </button>
            {report && (
              <div role="status" className="flex flex-col gap-1 text-sm">
                {report.matched === 0 && report.unmatched.length === 0 ? (
                  <p className="font-semibold text-accent-text">{t.paste.none}</p>
                ) : (
                  <p className="font-semibold">{t.paste.matched(report.matched)}</p>
                )}
                {report.unmatched.length > 0 && (
                  <>
                    <p className="font-semibold text-gold-ink">
                      {t.paste.unmatched(report.unmatched.length)}
                    </p>
                    <ul className="list-disc pl-5">
                      {report.unmatched.map((u, n) => (
                        <li key={n} className="break-words">
                          {u.name}
                          {u.countryCode && ` (${u.countryCode})`}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>
        </details>
      )}

      {places && rows.length > 0 && <PlacesToEnter {...places} missing={placesMissing} />}
      {(manager || !places) && (
        <p
          role="status"
          className={
            missing > 0
              ? "rounded-2xl bg-gold-soft px-3.5 py-3 text-sm font-semibold text-gold-ink"
              : "rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold"
          }
        >
          {manager ? t.missing(missing, rows.filter((r) => r.linedUp).length) : t.podiumOnly}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="rounded-card bg-muted p-4 text-sm">{t.empty}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((r) => (
            <li
              key={r.athleteId}
              aria-label={r.name}
              className="flex flex-col gap-2.5 rounded-card border border-border bg-card p-3"
            >
              <div className="flex items-center gap-2">
                <span aria-hidden className="text-lg">
                  <CountryFlag code={r.countryCode} />
                </span>
                <span className="min-w-0 flex-1 break-words font-semibold">{r.name}</span>
                {r.linedUp && (
                  <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-bold text-brand-ink">
                    {r.status === "" ? t.linedUpMissing : t.linedUp}
                  </span>
                )}
              </div>
              {/* On a phone the status takes its own row: its longest name would not fit (#2772). */}
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem]">
                <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-muted-foreground sm:col-span-1">
                  {t.status}
                  <select
                    value={r.status}
                    onChange={(e) =>
                      update(r.athleteId, { status: e.target.value as PerformanceStatus | "" })
                    }
                    className="min-h-11 rounded-xl border-2 border-border bg-background px-2 text-base text-foreground"
                  >
                    <option value="">{t.statusName.none}</option>
                    {PERFORMANCE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t.statusName[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                  {t.place}
                  <input
                    value={r.place}
                    disabled={r.status !== "" && r.status !== "ok"}
                    onChange={(e) =>
                      update(r.athleteId, {
                        place: e.target.value.replace(/\D/g, ""),
                        status: r.status === "" ? "ok" : r.status,
                      })
                    }
                    inputMode="numeric"
                    maxLength={3}
                    className="min-h-11 w-full rounded-xl border-2 border-border bg-background px-2 font-mono text-base text-foreground disabled:opacity-50"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                  {t.mark}
                  <input
                    value={r.mark}
                    aria-invalid={outOfRange(r) ? true : undefined}
                    disabled={r.status !== "" && r.status !== "ok"}
                    onChange={(e) =>
                      update(r.athleteId, {
                        mark: e.target.value,
                        status: r.status === "" ? "ok" : r.status,
                      })
                    }
                    inputMode="decimal"
                    maxLength={12}
                    className="min-h-11 w-full rounded-xl border-2 border-border bg-background px-2 font-mono text-base text-foreground disabled:opacity-50 aria-invalid:border-accent-text"
                  />
                  {outOfRange(r) && <span className="text-accent-text">{t.outOfRange}</span>}
                </label>
              </div>
              {r.status === "ok" && (
                <fieldset className="flex flex-wrap gap-2">
                  <legend className="sr-only">{t.records(r.name)}</legend>
                  {RECORD_FLAGS.map((flag) => {
                    const on = r.records.includes(flag);
                    return (
                      <label
                        key={flag}
                        title={t.recordName[flag]}
                        className={
                          on
                            ? "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full bg-gold-soft px-3 text-sm font-bold text-gold-ink ring-2 ring-gold-ink"
                            : "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-border px-3 text-sm font-bold"
                        }
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          aria-label={t.recordName[flag]}
                          onChange={() =>
                            update(r.athleteId, {
                              records: on
                                ? r.records.filter((f) => f !== flag)
                                : [...r.records, flag],
                            })
                          }
                        />
                        {t.recordShort[flag]}
                      </label>
                    );
                  })}
                </fieldset>
              )}
            </li>
          ))}
        </ol>
      )}

      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.error === "RESULT_NOBODY_RANKED" && cancelHref && (
        <div className="flex flex-col gap-2 text-sm">
          <p>{messages.incompletePodium.nobodyRanked}</p>
          <Link href={cancelHref} className={buttonVariants({ variant: "muted" })}>
            {messages.incompletePodium.cancel}
          </Link>
        </div>
      )}
      {/* #702: a mark out of the usual range is a warning; the admin may confirm it. */}
      {(state.error === "MARK_OUT_OF_RANGE_CONFIRM" || confirmed) && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            name="confirmOutOfRange"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="size-5 accent-primary"
          />
          {t.confirmOutOfRange}
        </label>
      )}
      <SubmitButton intent="check" pendingLabel={t.checking}>
        {t.check}
      </SubmitButton>

      <BottomSheet open={reviewing} onClose={() => setReviewing(false)} title={t.review.title}>
        {state.preview && (
          <Review
            preview={state.preview}
            rows={rows}
            places={places}
            // The podium has its own warning, « Podium incomplet ».
            placesMissing={placesMissing.filter((place) => place > 3)}
            onCorrect={() => setReviewing(false)}
          />
        )}
      </BottomSheet>
    </form>
  );
}

/**
 * « Vérifie avant d'envoyer » (#1303): the podium with its marks, what it gives (players scored,
 * perfect podiums, players who beat FrenchTrack on a challenge), then « Corriger » or « Envoyer ».
 * Inside the sheet's form: « Envoyer » sends the lines checked.
 */
function Review({
  preview,
  rows,
  places,
  placesMissing,
  onCorrect,
}: {
  preview: NonNullable<SheetActionState["preview"]>;
  rows: PerformanceRow[];
  places: AskedPlaces | null;
  placesMissing: number[];
  onCorrect: () => void;
}) {
  const { podium, emptyRanks, recordGaps, finishedSeasons, summary } = preview;
  const tiles = summary
    ? [
        { value: summary.scored, label: t.review.scored },
        { value: summary.perfect, label: t.review.perfect },
        ...(summary.beatFrenchTrack !== null
          ? [{ value: summary.beatFrenchTrack, label: t.review.beatFrenchTrack }]
          : []),
      ]
    : [];
  return (
    <div className="flex flex-col gap-4">
      <ol aria-label={t.review.podium} className="flex flex-col gap-2">
        {podium.map((line) => {
          const athlete = rows.find((r) => r.athleteId === line.athleteId);
          return (
            <li
              key={line.athleteId}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-muted px-3 py-2"
            >
              <MedalDot rank={line.rank} size="sm" />
              <span aria-hidden>{athlete ? <CountryFlag code={athlete.countryCode} /> : null}</span>
              <span className="min-w-0 flex-1 break-words font-semibold">
                {athlete?.name ?? "?"}
              </span>
              <span className="shrink-0 font-mono text-sm">
                {line.mark ?? (
                  <span className="font-sans text-muted-foreground">{t.review.noMark}</span>
                )}
              </span>
            </li>
          );
        })}
        {emptyRanks.map((rank) => (
          <li
            key={rank}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-muted-foreground"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-current font-game text-[15px] leading-none font-black"
            >
              {rank}
            </span>
            {messages.event.emptyStep}
          </li>
        ))}
      </ol>
      <IncompletePodium
        taken={podium.map((line) => line.rank)}
        empty={emptyRanks}
        final={summary !== null}
      />
      {places && placesMissing.length > 0 && <PlacesToEnter {...places} missing={placesMissing} />}
      <RecordGaps
        gaps={recordGaps.map((g) => ({
          ...g,
          name: rows.find((r) => r.athleteId === g.athleteId)?.name ?? "?",
        }))}
      />
      <FinishedSeasons count={finishedSeasons} />
      {tiles.length > 0 && (
        <dl className="grid grid-cols-3 gap-2">
          {tiles.map((tile) => (
            <div
              key={tile.label}
              className="flex flex-col-reverse items-center gap-0.5 rounded-xl border border-border p-2 text-center"
            >
              <dt className="text-xs font-semibold text-muted-foreground">{tile.label}</dt>
              <dd className="font-mono text-2xl font-extrabold">{tile.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="rounded-2xl bg-gold-soft px-3.5 py-3 text-sm font-semibold text-gold-ink">
        {summary ? t.review.note : t.review.heatNote}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCorrect} className={buttonVariants({ variant: "muted" })}>
          {t.review.correct}
        </button>
        <SubmitButton intent="send" pendingLabel={t.review.sending}>
          {t.review.send}
        </SubmitButton>
      </div>
    </div>
  );
}
