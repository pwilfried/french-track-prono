"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SECTION_TITLE } from "@/components/game/section-title";
import {
  nextScaleValue,
  scaleBounds,
  scaleChanges,
  scoringRulesOf,
  type ScaleChange,
  type ScaleValue,
} from "@/domain/scale";
import { SCALE_EXAMPLES, simulateScale } from "@/domain/scale-simulator";
import { DEFAULT_RULES } from "@/domain/scoring";
import { cn } from "@/lib/utils";

const text = messages.scale;

const GROUPS = [
  { id: "podium", keys: ["exact_slot", "wrong_place", "perfect_podium"] },
  { id: "bonus", keys: ["flair_bonus", "flair_threshold", "flair_min_players"] },
  { id: "odds", keys: ["odds_exact", "odds_one_off", "odds_two_off"] },
  { id: "marks", keys: ["mark_exact", "mark_near"] },
] as const;

const STEP_BUTTON =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border-2 border-game-edge-strong text-xl font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:opacity-35";

const FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold";

/**
 * The scale of the back-office (#1310): the simulator, every value with − and +, and the bar that
 * leads to the review. Nothing is saved here. `draft`: the values being changed, `onDraft`: told
 * of every change; `reviewHref`: the page that checks them.
 */
export function ScaleEditor({
  current,
  draft = [],
  onDraft,
  reviewHref,
}: {
  current: ScaleValue[];
  draft?: ScaleValue[];
  onDraft?: (changes: ScaleChange[]) => void;
  reviewHref: (changes: ScaleChange[]) => string;
}) {
  const [proposed, setProposed] = useState(draft);
  const changes = scaleChanges(current, proposed);
  const propose = (values: ScaleValue[]) => {
    setProposed(values);
    onDraft?.(scaleChanges(current, values));
  };
  const change = (key: string, value: number) =>
    propose([...proposed.filter((v) => v.key !== key), { key, value }]);

  return (
    <>
      <Simulator current={current} changes={changes} />
      {GROUPS.map(({ id, keys }) => {
        const rows = current.filter((v) => (keys as readonly string[]).includes(v.key));
        if (rows.length === 0) return null;
        return (
          <section key={id} aria-labelledby={`group-${id}`} className="flex flex-col gap-2">
            <h2 id={`group-${id}`} className={SECTION_TITLE}>
              {text.groups[id]}
            </h2>
            <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
              {rows.map((rule) => (
                <ValueRow
                  key={rule.key}
                  rule={rule}
                  after={changes.find((c) => c.key === rule.key)?.after}
                  onChange={(value) => change(rule.key, value)}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p
            role="status"
            className="min-w-0 basis-full text-sm min-[360px]:flex-1 min-[360px]:basis-0"
          >
            {changes.length > 0 && (
              <span className="font-game text-xl font-bold text-game-gold-text">
                {changes.length}{" "}
              </span>
            )}
            {text.pending(changes.length)}
          </p>
          {changes.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => propose([])}
                className={cn("min-h-12 rounded-xl px-2 text-sm font-semibold", FOCUS)}
              >
                {text.reset}
              </button>
              <Link
                href={reviewHref(changes)}
                className={cn(
                  "inline-flex min-h-12 items-center rounded-xl bg-game-action px-4 font-extrabold text-white",
                  FOCUS,
                )}
              >
                {text.review}
              </Link>
            </>
          ) : (
            <button
              type="button"
              disabled
              className="min-h-12 rounded-xl bg-muted px-4 font-extrabold text-muted-foreground"
            >
              {text.review}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** One value between − and +; changed, it turns gold and says what it was. */
function ValueRow({
  rule,
  after,
  onChange,
}: {
  rule: ScaleValue;
  after: number | undefined;
  onChange: (value: number) => void;
}) {
  const { key } = rule;
  const label = text.rules[key] ?? key;
  const changed = after !== undefined;
  const value = after ?? rule.value;
  const bounds = scaleBounds(key);
  const down = nextScaleValue({ key, value }, -1);
  const up = nextScaleValue({ key, value }, 1);
  return (
    <li className={cn("flex items-center gap-2.5 px-3 py-2.5", changed && "bg-game-gold/15")}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span
          className={cn(
            "block text-xs",
            changed ? "font-semibold text-game-gold-text" : "text-muted-foreground",
          )}
        >
          {changed
            ? text.before(key, rule.value, value)
            : bounds && text.range(key, bounds.min, bounds.max)}
        </span>
      </span>
      <button
        type="button"
        aria-label={text.less(label)}
        disabled={down === null}
        onClick={() => down !== null && onChange(down)}
        className={STEP_BUTTON}
      >
        <span aria-hidden>−</span>
      </button>
      <span
        aria-live="polite"
        className={cn(
          "min-w-12 shrink-0 text-center font-game text-2xl font-bold tabular-nums",
          changed && "text-game-gold-text",
        )}
      >
        {text.shown(key, value)}
      </span>
      <button
        type="button"
        aria-label={text.more(label)}
        disabled={up === null}
        onClick={() => up !== null && onChange(up)}
        className={STEP_BUTTON}
      >
        <span aria-hidden>+</span>
      </button>
    </li>
  );
}

/** An example of prediction, its points with the scale of today and with the changes. */
function Simulator({ current, changes }: { current: ScaleValue[]; changes: ScaleChange[] }) {
  const [index, setIndex] = useState(0);
  const example = SCALE_EXAMPLES[index]!;
  const rules = { ...DEFAULT_RULES, ...scoringRulesOf(current) };
  const proposed = scoringRulesOf(changes.map((c) => ({ key: c.key, value: c.after })));
  const before = simulateScale(example, rules);
  const after = simulateScale(example, { ...rules, ...proposed });
  const t = text.simulator;
  return (
    <section
      aria-labelledby="simulator"
      className="game-night flex flex-col gap-2 rounded-card border border-game-edge p-4"
    >
      <h2 id="simulator" className="text-sm font-bold text-game-gold">
        {t.title}
      </h2>
      <p className="font-semibold">{t.examples[example]}</p>
      <p aria-live="polite" className="flex items-baseline gap-4 text-sm text-game-ink-soft">
        <span>
          {t.before}{" "}
          <span className="font-game text-2xl font-bold text-game-ink tabular-nums">{before}</span>{" "}
          {t.unit(before)}
        </span>
        <span>
          {t.after}{" "}
          <span className="font-game text-4xl font-bold text-game-gold tabular-nums">{after}</span>{" "}
          {t.unit(after)}
        </span>
      </p>
      <p className="text-sm text-game-ink-soft">
        {changes.length === 0 ? t.idle : before === after ? t.untouched : t.touched}
      </p>
      <button
        type="button"
        onClick={() => setIndex((index + 1) % SCALE_EXAMPLES.length)}
        className={cn(
          "min-h-11 self-start rounded-xl border-2 border-game-edge-strong px-3.5 font-bold",
          FOCUS,
        )}
      >
        {t.next}
      </button>
    </section>
  );
}
