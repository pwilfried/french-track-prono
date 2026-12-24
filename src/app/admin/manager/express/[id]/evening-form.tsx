"use client";

import { startTransition, useActionState, useState } from "react";

import type { ExpressCandidateEvent, ExpressEvening } from "@/application/manager-express-admin";
import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import {
  EXPRESS_BOUNDS,
  expressLock,
  expressProblem,
  expressTeamCounts,
} from "@/domain/manager-express";
import { managerFamilyOf, type ManagerFamily } from "@/domain/manager-rules";
import { cn } from "@/lib/utils";

import { saveExpressEveningAction, type ExpressSaveState } from "../actions";

const t = messages.managerExpress;
const THREE: ManagerFamily[] = ["sprint", "distance", "field"];
const PROBLEM_CODES = {
  events: "EXPRESS_EVENTS",
  families: "EXPRESS_FAMILIES",
  athletes: "EXPRESS_ATHLETES",
  late: "EXPRESS_LATE",
  choice: "EXPRESS_CHOICE",
} as const;
const box =
  "min-h-11 w-16 shrink-0 rounded-xl border-2 border-border bg-card px-1.5 text-center font-mono text-lg font-bold";

/** One event of the evening as the admin edits it: the athletes kept and their typed prices. */
type Slot = { eventId: string; kept: string[]; prices: Record<string, string> };

const familyOf = (c: ExpressCandidateEvent) => (c.family ? managerFamilyOf(c.family, THREE) : null);

function initialSlots(evening: ExpressEvening): Slot[] {
  return Array.from({ length: evening.eventCount }, (_, i) => {
    const event = evening.events[i];
    if (!event) return { eventId: "", kept: [], prices: {} };
    return {
      eventId: event.eventId,
      kept: event.prices.map((p) => p.athleteId),
      prices: Object.fromEntries(event.prices.map((p) => [p.athleteId, String(p.price)])),
    };
  });
}

/**
 * The evening of the back-office (#2039): its settings (credits, number of events), each event
 * with its kept athletes and prices, the live check of the teams, then save or publish. The
 * database checks everything again; once published, nothing here can be changed.
 */
export function EveningForm({ evening }: { evening: ExpressEvening }) {
  const [state, action, pending] = useActionState<ExpressSaveState, FormData>(
    saveExpressEveningAction,
    {},
  );
  // The button pressed, for its « … en cours » label.
  const [intent, setIntent] = useState<"save" | "publish">("save");
  const [budget, setBudget] = useState(String(evening.budget));
  const [slots, setSlots] = useState<Slot[]>(() => initialSlots(evening));
  const frozen = evening.publishedAt !== null || state.lockAt !== undefined;
  const candidates = evening.candidates.filter((c) => familyOf(c) !== null);
  const byId = new Map(candidates.map((c) => [c.eventId, c]));

  const update = (index: number, change: (slot: Slot) => Slot) =>
    setSlots((all) => all.map((slot, i) => (i === index ? change(slot) : slot)));

  const chosen = slots.filter((s) => byId.has(s.eventId));
  const events = chosen.map((s) => ({
    eventId: s.eventId,
    prices: s.kept.map((athleteId) => ({ athleteId, price: Number(s.prices[athleteId] ?? "") })),
  }));
  const draft = {
    budget: Number(budget),
    eventCount: slots.length,
    events: chosen.map((s, i) => ({
      family: byId.get(s.eventId)!.family!,
      startsAt: byId.get(s.eventId)!.startsAt,
      prices: events[i]!.prices.map((p) => p.price),
    })),
  };
  const problem = expressProblem(draft, new Date());
  const counts = expressTeamCounts(
    draft.events.map((e) => e.prices),
    draft.budget,
  );
  const lock = expressLock(draft.events);
  const { min: minEvents, max: maxEvents } = EXPRESS_BOUNDS.events;
  const { min: minKept, max: maxKept } = EXPRESS_BOUNDS.athletesPerEvent;

  return (
    // Sent by hand, not through `action`: React would reset the form after the action, and the
    // selects and boxes would no longer show what the admin chose.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(event.currentTarget, submitter);
        setIntent(data.get("intent") === "publish" ? "publish" : "save");
        startTransition(() => action(data));
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="id" value={evening.id} />
      <input type="hidden" name="eventCount" value={slots.length} />
      <input type="hidden" name="events" value={JSON.stringify(events)} />
      <fieldset
        disabled={frozen}
        aria-labelledby="express-rules"
        className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
      >
        <h2 id="express-rules" className="font-display text-xl font-bold uppercase">
          {t.rules}
        </h2>
        <label className="flex items-center justify-between gap-3">
          <span className="font-semibold">{t.budget}</span>
          <input
            name="budget"
            type="number"
            inputMode="numeric"
            required
            min={EXPRESS_BOUNDS.budget.min}
            max={EXPRESS_BOUNDS.budget.max}
            step={1}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            className={box}
          />
        </label>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <p>
            <span className="block font-semibold">{t.eventCount(slots.length)}</span>
            <span className="block text-sm text-muted-foreground">
              {t.eventCountHint(minEvents, maxEvents)}
            </span>
          </p>
          <div className="flex shrink-0 gap-1">
            {slots.length > minEvents && (
              <button
                type="button"
                aria-label={t.removeEventLabel}
                onClick={() => setSlots((all) => all.slice(0, -1))}
                className="min-h-11 px-2 font-semibold underline underline-offset-4"
              >
                {t.removeEvent}
              </button>
            )}
            {slots.length < maxEvents && (
              <button
                type="button"
                aria-label={t.addEventLabel}
                onClick={() => setSlots((all) => [...all, { eventId: "", kept: [], prices: {} }])}
                className="min-h-11 px-2 font-semibold underline underline-offset-4"
              >
                {t.addEvent}
              </button>
            )}
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{t.familyHint}</p>
      </fieldset>

      {slots.map((slot, index) => {
        const event = byId.get(slot.eventId);
        const family = event ? familyOf(event) : null;
        const title = event
          ? messages.events.name(event.discipline, event.gender)
          : t.slot(index + 1);
        const regionId = `express-slot-${index}`;
        return (
          <fieldset
            key={index}
            disabled={frozen}
            aria-labelledby={regionId}
            className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
          >
            <div>
              <h2 id={regionId} className="font-display text-xl font-bold uppercase break-words">
                {title}
              </h2>
              {event && family && (
                <p className="text-sm text-muted-foreground">
                  {t.eventMeta(t.family[family as keyof typeof t.family], t.time(event.startsAt))}
                  {", "}
                  {t.priced(slot.kept.length)}
                </p>
              )}
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-semibold">{t.slot(index + 1)}</span>
              <select
                value={slot.eventId}
                onChange={(e) =>
                  update(index, () => ({ eventId: e.target.value, kept: [], prices: {} }))
                }
                className="min-h-11 rounded-xl border-2 border-border bg-card px-2 text-base"
              >
                <option value="">{t.chooseEvent}</option>
                {candidates
                  .filter(
                    (c) =>
                      c.eventId === slot.eventId || !slots.some((s) => s.eventId === c.eventId),
                  )
                  .map((c) => (
                    <option key={c.eventId} value={c.eventId}>
                      {`${messages.events.name(c.discipline, c.gender)}, ${t.time(c.startsAt)}`}
                    </option>
                  ))}
              </select>
            </label>
            {event &&
              (event.entrants.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.noEntrant}</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">{t.keepHint(minKept, maxKept)}</p>
                  <ul className="flex flex-col">
                    {event.entrants.map((a) => {
                      const kept = slot.kept.includes(a.athleteId);
                      return (
                        <li
                          key={a.athleteId}
                          className="flex items-center gap-3 border-t border-border py-2"
                        >
                          <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                            <input
                              type="checkbox"
                              aria-label={t.keep(a.name)}
                              checked={kept}
                              disabled={!kept && slot.kept.length >= maxKept}
                              onChange={() =>
                                update(index, (s) => ({
                                  ...s,
                                  kept: kept
                                    ? s.kept.filter((id) => id !== a.athleteId)
                                    : [...s.kept, a.athleteId],
                                }))
                              }
                              className="size-6 shrink-0 accent-primary"
                            />
                            <span className="min-w-0">
                              <span className="block font-semibold break-words">{a.name}</span>
                              {a.seasonBest && (
                                <span className="block text-sm text-muted-foreground">
                                  {t.seasonBest(a.seasonBest)}
                                </span>
                              )}
                            </span>
                          </label>
                          {kept && (
                            <input
                              type="number"
                              inputMode="numeric"
                              required
                              aria-label={t.price(a.name)}
                              min={EXPRESS_BOUNDS.price.min}
                              max={EXPRESS_BOUNDS.price.max}
                              step={1}
                              value={slot.prices[a.athleteId] ?? ""}
                              onChange={(e) =>
                                update(index, (s) => ({
                                  ...s,
                                  prices: { ...s.prices, [a.athleteId]: e.target.value },
                                }))
                              }
                              className={box}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ))}
          </fieldset>
        );
      })}

      <section aria-labelledby="express-check" className="flex flex-col gap-2">
        <h2 id="express-check" className="font-display text-xl font-bold uppercase">
          {t.check}
        </h2>
        {counts.within + counts.over > 0 && (
          <p className="text-lg">{t.counts(counts.within, counts.over, draft.budget)}</p>
        )}
        {!frozen && (
          <p className="font-semibold">
            {problem ? messages.errors[PROBLEM_CODES[problem]] : t.ready}
          </p>
        )}
        {lock && <p className="text-muted-foreground">{t.lock(t.time(lock))}</p>}
      </section>

      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.saved && !frozen && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {t.saved}
        </p>
      )}
      {frozen ? (
        <p role="status" className="font-semibold text-success-text">
          {t.published(state.lockAt ?? evening.lockAt!)}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <button
            type="submit"
            name="intent"
            value="publish"
            disabled={pending}
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-game-action px-4 text-lg font-extrabold text-white shadow-[0_4px_0_var(--game-action-shadow)] focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-0.5 active:shadow-[0_2px_0_var(--game-action-shadow)] disabled:opacity-60 motion-reduce:active:translate-y-0"
          >
            {pending && intent === "publish" ? t.publishing : t.publish}
          </button>
          <button
            type="submit"
            name="intent"
            value="save"
            disabled={pending}
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            {pending && intent === "save" ? t.saving : t.save}
          </button>
        </div>
      )}
    </form>
  );
}
