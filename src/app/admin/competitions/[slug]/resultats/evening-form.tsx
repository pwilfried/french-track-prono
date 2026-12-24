"use client";

import { useRef, useState, useTransition } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";

import { readEveningAction, sendEveningEventAction, type EveningView } from "./actions";

const t = messages.eveningResults;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";
const button =
  "flex min-h-12 items-center justify-center rounded-full bg-primary px-4 text-center font-extrabold text-primary-foreground disabled:opacity-60";

type Item = EveningView["items"][number];
type State = "idle" | "sending" | "sent" | { error: ErrorCode };

/**
 * Drop or paste the results of a whole evening, read the podiums one by one, send what is ready:
 * one event after the other, a failure keeps the others and is sent again alone. The server reads
 * the text again on every sending; nothing of the preview is trusted.
 */
export function EveningForm({ competition }: { competition: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [view, setView] = useState<EveningView | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [states, setStates] = useState<Record<string, State>>({});
  const [correct, setCorrect] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState<Record<string, boolean>>({});
  const [reading, startRead] = useTransition();
  const [sendingAll, startSendAll] = useTransition();

  const sendable = (i: Item) => {
    const blocking = i.problems.filter(
      (p) => !(p === "MARK_OUT_OF_RANGE" && confirm[i.slug ?? ""]),
    );
    return (
      i.slug !== null &&
      !i.open &&
      blocking.length === 0 &&
      states[i.slug] !== "sent" &&
      (i.stored !== "different" || correct[i.slug]) &&
      i.stored !== "same"
    );
  };

  async function send(i: Item) {
    if (!view || !i.slug) return;
    const slug = i.slug;
    setStates((s) => ({ ...s, [slug]: "sending" }));
    const data = new FormData();
    data.set("competition", competition);
    data.set("event", slug);
    data.set("text", view.text);
    if (correct[slug]) data.set("correct", "on");
    if (confirm[slug]) data.set("confirmOutOfRange", "on");
    const outcome = await sendEveningEventAction(data);
    setStates((s) => ({ ...s, [slug]: "error" in outcome ? { error: outcome.error } : "sent" }));
  }

  const ready = view?.items.filter(sendable) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <form
        ref={form}
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          data.set("competition", competition);
          setError(null);
          startRead(async () => {
            const outcome = await readEveningAction(data);
            if ("error" in outcome) {
              setView(null);
              setError(outcome.error);
              return;
            }
            setView(outcome);
            setStates({});
          });
        }}
      >
        <label className="flex flex-col gap-1 font-bold">
          {t.pdf}
          <input name="file" type="file" accept="application/pdf" className={field} />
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
          <ul className="flex flex-col gap-2">
            {view.items.map((i, n) => {
              const state = i.slug ? (states[i.slug] ?? "idle") : "idle";
              return (
                <li
                  key={`${i.slug ?? "none"}-${n}`}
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
                  {i.podium.length > 0 && (
                    <ol className="text-sm">
                      {i.podium.map((p) => (
                        <li key={`${p.rank}-${p.name}`}>
                          {p.rank}. {p.name} {p.mark && <span className="font-mono">{p.mark}</span>}
                        </li>
                      ))}
                    </ol>
                  )}
                  {i.stored === "different" && <p className="text-sm font-bold">{t.different}</p>}
                  {i.open && <p className="text-sm font-bold">{t.open}</p>}
                  {i.unmatched > 0 && <p className="text-sm">{t.unmatched(i.unmatched)}</p>}
                  {i.problems.map((p) => (
                    <p key={p} className="text-sm font-bold">
                      {t.problem[p as keyof typeof t.problem]}
                    </p>
                  ))}
                  {i.slug && i.problems.includes("MARK_OUT_OF_RANGE") && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={confirm[i.slug] ?? false}
                        onChange={(e) => setConfirm((c) => ({ ...c, [i.slug!]: e.target.checked }))}
                      />
                      {t.confirmMark}
                    </label>
                  )}
                  {i.slug && i.stored === "different" && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={correct[i.slug] ?? false}
                        onChange={(e) => setCorrect((c) => ({ ...c, [i.slug!]: e.target.checked }))}
                      />
                      {t.correct}
                    </label>
                  )}
                  {typeof state === "object" && (
                    <p role="alert" className="text-sm font-bold">
                      {messages.errors[state.error]}
                    </p>
                  )}
                  {i.slug && sendable(i) && (
                    <button
                      type="button"
                      disabled={state === "sending"}
                      onClick={() => void send(i)}
                      className={button}
                    >
                      {state === "sending"
                        ? t.sending
                        : typeof state === "object"
                          ? t.retry
                          : t.sendOne}
                    </button>
                  )}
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
    </div>
  );
}
