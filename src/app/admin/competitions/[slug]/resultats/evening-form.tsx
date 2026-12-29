"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { FinishedSeasons } from "@/components/admin/finished-seasons";
import { IncompletePodium } from "@/components/admin/incomplete-podium";
import { RecordGaps } from "@/components/admin/record-gaps";
import { blockingProblems, type EveningConfirmations } from "@/domain/evening-results";

import { readEveningAction, sendEveningEventAction, type EveningView } from "./actions";

const t = messages.eveningResults;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";
const button =
  "flex min-h-12 items-center justify-center rounded-full bg-primary px-4 text-center font-extrabold text-primary-foreground disabled:opacity-60";
const ghost =
  "flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 text-center font-bold disabled:opacity-60";

type Item = EveningView["items"][number];
type State = "idle" | "sending" | "sent" | { error: ErrorCode };
type Choices = {
  event: Record<number, string>;
  athlete: Record<number, Record<number, string>>;
};
type Podium = Item["podium"];

function PodiumList({ podium, label }: { podium: Podium; label?: string }) {
  return (
    <div>
      {label && <p className="text-xs font-extrabold text-muted-foreground">{label}</p>}
      <ol className="text-sm">
        {podium.map((p) => (
          <li key={`${p.rank}-${p.name}`}>
            {p.rank}. {p.name} {p.mark && <span className="font-mono">{p.mark}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Drop or paste the results of a whole evening, read the podiums one by one, send what is ready:
 * one event after the other, a failure keeps the others and is sent again alone. Where the app only
 * proposes (event, close name, mark out of range) the admin chooses; the server reads the text and
 * the choices again on every sending, nothing of the preview is trusted.
 */
export function EveningForm({ competition }: { competition: string }) {
  const [view, setView] = useState<EveningView | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [states, setStates] = useState<Record<number, State>>({});
  const [correct, setCorrect] = useState<Record<number, boolean>>({});
  const [confirm, setConfirm] = useState<Record<number, EveningConfirmations>>({});
  const [choices, setChoices] = useState<Choices>({ event: {}, athlete: {} });
  const [opened, setOpened] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [reading, startRead] = useTransition();
  const [sendingAll, startSendAll] = useTransition();

  const sendable = (i: Item) => {
    return (
      i.slug !== null &&
      !i.open &&
      blockingProblems(i.problems, confirm[i.block] ?? {}).length === 0 &&
      states[i.block] !== "sent" &&
      (i.stored !== "different" || correct[i.block]) &&
      i.stored !== "same"
    );
  };

  const confirmOne = (block: number, change: EveningConfirmations) =>
    setConfirm((c) => ({ ...c, [block]: { ...c[block], ...change } }));

  function read(data: FormData, next: Choices, keepStates: boolean) {
    data.set("competition", competition);
    data.set("choices", JSON.stringify(next));
    setError(null);
    startRead(async () => {
      const outcome = await readEveningAction(data);
      if ("error" in outcome) {
        setView(null);
        setError(outcome.error);
        return;
      }
      setView(outcome);
      setChoices(next);
      if (!keepStates) {
        setStates({});
        setConfirm({});
        setCorrect({});
        setOpened(null);
      }
    });
  }

  /** The admin picks an event or a name: the same text is read again with the pick. */
  function choose(next: Choices) {
    if (!view) return;
    const data = new FormData();
    data.set("text", view.text);
    read(data, next, true);
  }

  async function send(i: Item) {
    if (!view || !i.slug) return;
    const block = i.block;
    setStates((s) => ({ ...s, [block]: "sending" }));
    const data = new FormData();
    data.set("competition", competition);
    data.set("block", String(block));
    data.set("text", view.text);
    data.set("choices", JSON.stringify(choices));
    if (correct[block]) data.set("correct", "on");
    if (confirm[block]?.outOfRange) data.set("confirmOutOfRange", "on");
    if (confirm[block]?.incomplete) data.set("confirmIncomplete", "on");
    const outcome = await sendEveningEventAction(data);
    setStates((s) => ({ ...s, [block]: "error" in outcome ? { error: outcome.error } : "sent" }));
  }

  const ready = view?.items.filter(sendable) ?? [];
  const sheet = view && opened !== null ? view.items[opened] : undefined;

  function controls(i: Item) {
    const state = states[i.block] ?? "idle";
    return (
      <>
        {i.stored === "different" && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={correct[i.block] ?? false}
              onChange={(e) => setCorrect((c) => ({ ...c, [i.block]: e.target.checked }))}
            />
            {t.correct}
          </label>
        )}
        {typeof state === "object" && (
          <p role="alert" className="text-sm font-bold">
            {messages.errors[state.error]}
          </p>
        )}
        {sendable(i) && (
          <button
            type="button"
            disabled={state === "sending"}
            onClick={() => void send(i)}
            className={button}
          >
            {state === "sending" ? t.sending : typeof state === "object" ? t.retry : t.sendOne}
          </button>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          read(new FormData(e.currentTarget), { event: {}, athlete: {} }, false);
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t.pdf}
          <input
            name="file"
            type="file"
            accept="application/pdf,.pdf"
            className="min-h-11 text-sm"
          />
          <span className="font-normal text-muted-foreground">{t.fileHint}</span>
        </label>
        <label className="flex flex-col gap-1 font-bold">
          {t.paste}
          <textarea name="text" rows={6} maxLength={200000} className={`${field} py-2`} />
        </label>
        <button type="submit" disabled={reading} className={button}>
          {reading ? t.reading : t.read}
        </button>
      </form>
      {error && (
        <p role="alert" className="rounded-card bg-muted p-3 font-bold">
          {messages.errors[error]}
        </p>
      )}
      {view && (
        <>
          {view.skipped > 0 && (
            <p className="rounded-card bg-muted p-3">{t.skipped(view.skipped)}</p>
          )}
          <FinishedSeasons count={view.finishedSeasons} />
          <ul className="flex flex-col gap-2">
            {view.items.map((i) => {
              const state = states[i.block] ?? "idle";
              const pickedEvent = choices.event[i.block] !== undefined;
              return (
                <li
                  key={i.block}
                  className="flex flex-col gap-1.5 rounded-card border border-border bg-card p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="min-w-0 break-words">{i.title}</strong>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-extrabold">
                      {state === "sent"
                        ? t.sent
                        : i.stored === "same"
                          ? t.same
                          : i.problems.length > 0 || i.open
                            ? t.toFix
                            : t.ready}
                    </span>
                  </div>
                  {i.slug === null && i.proposals.length > 0 && (
                    <label className="flex flex-col gap-1 text-sm font-bold">
                      {t.chooseEvent}
                      <select
                        className={field}
                        value=""
                        onChange={(e) =>
                          e.target.value &&
                          choose({
                            ...choices,
                            event: { ...choices.event, [i.block]: e.target.value },
                          })
                        }
                      >
                        <option value="">{t.chooseEventPlaceholder}</option>
                        {i.proposals.map((p) => (
                          <option key={p.slug} value={p.slug}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {pickedEvent && (
                    <button
                      type="button"
                      className={ghost}
                      onClick={() => {
                        const event = Object.fromEntries(
                          Object.entries(choices.event).filter(([k]) => Number(k) !== i.block),
                        );
                        choose({ ...choices, event });
                      }}
                    >
                      {t.change}
                    </button>
                  )}
                  {i.podium.length > 0 &&
                    (i.stored === "different" ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <PodiumList podium={i.previousPodium} label={t.before} />
                        <PodiumList podium={i.podium} label={t.after} />
                      </div>
                    ) : (
                      <PodiumList podium={i.podium} />
                    ))}
                  {i.stored === "different" && <p className="text-sm font-bold">{t.different}</p>}
                  {i.open && <p className="text-sm font-bold">{t.open}</p>}
                  {i.unmatched > 0 && <p className="text-sm">{t.unmatched(i.unmatched)}</p>}
                  {i.problems
                    // The incomplete podium has its own warning, below.
                    .filter((p) => p !== "PODIUM_INCOMPLETE")
                    .filter((p) => !(p === "ATHLETE_UNKNOWN" && i.suggestions.length > 0))
                    .map((p) => (
                      <p key={p} className="text-sm font-bold">
                        {t.problem[p]}
                      </p>
                    ))}
                  {i.problems.includes("ATHLETE_UNKNOWN") &&
                    i.suggestions.map((x) => (
                      <label key={x.row} className="flex flex-col gap-1 text-sm font-bold">
                        {t.nameAlmost(x.name)}
                        <select
                          className={field}
                          value=""
                          disabled={x.options.length === 0}
                          onChange={(e) =>
                            e.target.value &&
                            choose({
                              ...choices,
                              athlete: {
                                ...choices.athlete,
                                [i.block]: { ...choices.athlete[i.block], [x.row]: e.target.value },
                              },
                            })
                          }
                        >
                          <option value="">
                            {x.options.length === 0 ? t.nameNone : t.nameChoose}
                          </option>
                          {x.options.map((o) => (
                            <option key={o.athleteId} value={o.athleteId}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  {i.problems.includes("NOBODY_RANKED") && i.stored === "none" && (
                    <Link href={`/admin/${i.slug}#resultat`} className={ghost}>
                      {messages.incompletePodium.cancel}
                    </Link>
                  )}
                  {i.problems.includes("PODIUM_INCOMPLETE") && (
                    <>
                      <IncompletePodium taken={i.podium.map((p) => p.rank)} empty={i.emptyRanks} />
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={confirm[i.block]?.incomplete ?? false}
                          onChange={(e) => confirmOne(i.block, { incomplete: e.target.checked })}
                        />
                        {messages.incompletePodium.confirm}
                      </label>
                    </>
                  )}
                  {state !== "sent" && i.stored !== "same" && <RecordGaps gaps={i.recordGaps} />}
                  {i.problems.includes("MARK_OUT_OF_RANGE") && (
                    <div className="flex flex-col gap-1 rounded-xl bg-muted p-2">
                      <p className="text-sm font-bold">{t.markCard}</p>
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={confirm[i.block]?.outOfRange ?? false}
                          onChange={(e) => confirmOne(i.block, { outOfRange: e.target.checked })}
                        />
                        {t.confirmMark}
                      </label>
                    </div>
                  )}
                  {i.slug && (
                    <button
                      type="button"
                      className={ghost}
                      onClick={(e) => {
                        opener.current = e.currentTarget;
                        setOpened(i.block);
                      }}
                    >
                      {t.details}
                    </button>
                  )}
                  {controls(i)}
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-0 bg-background py-2">
            <button
              type="button"
              disabled={ready.length === 0 || sendingAll}
              onClick={() =>
                startSendAll(async () => {
                  for (const i of ready) await send(i);
                })
              }
              className={`${button} w-full`}
            >
              {sendingAll
                ? t.sending
                : ready.length === 0
                  ? t.nothingToSend
                  : t.sendAll(ready.length)}
            </button>
          </div>
        </>
      )}
      {view && sheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.sheetTitle(sheet.title)}
          className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center"
        >
          <div className="flex max-h-[90dvh] w-full flex-col gap-3 overflow-y-auto rounded-t-3xl bg-background p-4 sm:max-w-lg sm:rounded-3xl">
            <h2 className="text-lg font-extrabold">{sheet.title}</h2>
            {sheet.stored === "different" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <PodiumList podium={sheet.previousPodium} label={t.before} />
                <PodiumList podium={sheet.podium} label={t.after} />
              </div>
            )}
            <ul className="flex flex-col gap-1 text-sm">
              {sheet.sheet.map((l) => (
                <li key={`${l.name}-${l.place}`} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {t.place(l.place)} {l.name}
                  </span>
                  <span>
                    {l.status === "ok" ? (
                      l.mark ? (
                        <span className="font-mono">{l.mark}</span>
                      ) : (
                        t.noMark
                      )
                    ) : (
                      t.status[l.status as keyof typeof t.status]
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">{t.effect}</p>
            {controls(sheet)}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={ghost}
                disabled={opened === 0}
                onClick={() => setOpened((n) => (n === null ? n : Math.max(0, n - 1)))}
              >
                {t.previous}
              </button>
              <button
                type="button"
                className={ghost}
                disabled={opened === view.items.length - 1}
                onClick={() =>
                  setOpened((n) => (n === null ? n : Math.min(view.items.length - 1, n + 1)))
                }
              >
                {t.next}
              </button>
            </div>
            <button
              type="button"
              className={ghost}
              onClick={() => {
                setOpened(null);
                opener.current?.focus();
              }}
            >
              {t.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
