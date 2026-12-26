"use client";

import { useActionState, useState, type ReactNode } from "react";

import type { ManagerRuleSet } from "@/application/manager-rules";
import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { EmptySpot, StadiumMap } from "@/components/manager/stadium";
import { lineupPlaces } from "@/domain/manager-lineup";
import {
  changedRules,
  checkManagerRules,
  COVERED_LEAGUE_SIZE,
  type FamilyCoverage,
  type PricedAthlete,
  type RuleChange,
  type RulesCheck,
} from "@/domain/manager-consistency";
import {
  MANAGER_BONUSES,
  MANAGER_FAMILY_COUNTS,
  MAX_PLACES_PER_FAMILY,
  managerFamilies,
  type ManagerFamily,
  type ManagerFamilyCount,
  type TeamQuota,
} from "@/domain/manager-rules";
import { ROUND_HOUR_CHOICES } from "@/domain/manager-round";
import { cn } from "@/lib/utils";

import { saveManagerRulesAction, type ManagerRulesState } from "./actions";
import { parseManagerRulesForm } from "./parse-form";

const text = messages.managerRules;
const familyName = messages.team.groups;
const QUOTA_BOUNDS = ["min", "minPerSex", "maxPerSex"] as const satisfies (keyof TeamQuota)[];
const small =
  "min-h-11 w-14 rounded-xl border-2 border-border bg-card px-1.5 text-center font-mono text-base";

/**
 * The quotas a family starts from when the admin switches the families (#2099): the values of
 * 22 Dec. 2026, computed on the catalogue, for the field events together; the quotas of 16 Nov.
 * 2026 for jumps and throws apart.
 */
const START_QUOTA: Record<ManagerFamily, Omit<TeamQuota, "family">> = {
  sprint: { min: 4, minPerSex: 1, maxPerSex: 5 },
  distance: { min: 4, minPerSex: 1, maxPerSex: 5 },
  field: { min: 4, minPerSex: 1, maxPerSex: 5 },
  jumps: { min: 3, minPerSex: 1, maxPerSex: 4 },
  throws: { min: 3, minPerSex: 1, maxPerSex: 4 },
};

/** The banner sentence of a check, the same above the form and under each save button. */
function checkText(check: RulesCheck, budget: number): string {
  if (check.ok) return text.consistent(check.cheapest, budget);
  return check.code === "budget_too_low"
    ? text.inconsistent.budget_too_low(check.cheapest, check.budget)
    : text.inconsistent[check.code];
}

/** The label of a changed value, as the field shows it. */
function changeLabel(key: string): string {
  const [kind, a, b] = key.split(".") as [string, string, string];
  if (kind === "quota") {
    return text.changes.quota(
      familyName[a as ManagerFamily],
      text.quotaBound[b as keyof typeof text.quotaBound],
    );
  }
  const labels: Record<string, string> = {
    budget: text.budget,
    minTeamSize: text.minTeamSize,
    "lineup.families": text.lineupFamilies,
    "lineup.perFamily": text.lineupPerFamily,
    "lineup.bench": text.lineupBench,
    tablesDivisor: text.tablesDivisor,
    "rounds.firstHours": text.firstHours,
    "rounds.nextHours": text.nextHours,
    "pricing.curve.a": text.curveA,
    "pricing.curve.b": text.curveB,
    "pricing.curve.cap": text.curveCap,
    "pricing.participation.minFactor": text.minFactor,
    "pricing.participation.maxFactor": text.maxFactor,
    "pricing.participation.fullRate": text.fullRate,
    "pricing.participation.unknownFactor": text.unknownFactor,
    "pricing.oldMarkPenalty": text.oldMarkPenalty,
    "pricing.unfitFactor": text.unfitFactor,
  };
  if (kind === "bonus") return text.bonus[a as keyof typeof text.bonus];
  return labels[key] ?? key;
}

const shown = (n: number | null) =>
  n === null || Number.isNaN(n) ? text.changes.empty : String(n).replace(".", ",");

const PLACE_COUNTS = Array.from({ length: MAX_PLACES_PER_FAMILY }, (_, i) => i + 1);

/** A choice among a few values, as buttons side by side: native radios, one checked. */
function Segmented<T extends number>({
  legend,
  name,
  options,
  value,
  onChange,
  label,
}: {
  legend: string;
  name: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: (option: T) => string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-2 font-semibold">{legend}</legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map((option) => (
          <label
            key={option}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border-2 px-2 py-1.5 text-center text-sm font-bold has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ring",
              option === value
                ? "border-game-night bg-game-night text-white dark:border-primary dark:bg-primary dark:text-primary-foreground"
                : "border-border bg-card",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {label(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A block of rules, folded with its summary; one open at a time, each saved on its own. */
function Section({
  title,
  summary,
  reason,
  children,
}: {
  title: string;
  summary: string;
  reason?: string;
  children: ReactNode;
}) {
  return (
    <details
      name="manager-rules-block"
      className="group rounded-card border border-border bg-card p-3.5"
    >
      <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
        <span className="font-bold">{title}</span>
        <span className="text-sm text-muted-foreground">{summary}</span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        {children}
        <SubmitButton pendingLabel={text.saving}>{text.saveBlock}</SubmitButton>
        {reason && <p className="text-sm font-semibold text-accent-text">{reason}</p>}
      </div>
    </details>
  );
}

function NumberField({
  label,
  name,
  value,
  decimal = false,
}: {
  label: string;
  name: string;
  value: number;
  decimal?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3 font-semibold">
      {label}
      <input
        name={name}
        defaultValue={decimal ? String(value).replace(".", ",") : String(value)}
        inputMode={decimal ? "decimal" : "numeric"}
        required
        className={`${small} w-20 shrink-0`}
      />
    </label>
  );
}

export type CompetitionChoice = { slug: string; name: string; dates: string };

/** Every rule of French Track Manager in one form, saved at once (#418). */
export function ManagerRulesForm({
  initial,
  check,
  coverage,
  catalogue,
  competitions,
}: {
  initial: ManagerRuleSet;
  check: RulesCheck;
  coverage: FamilyCoverage[];
  catalogue: PricedAthlete[];
  competitions: CompetitionChoice[];
}) {
  const [state, action] = useActionState<ManagerRulesState, FormData>(saveManagerRulesAction, {});
  const { rules } = initial;
  const quota = (family: ManagerFamily) =>
    rules.quotas.find((q) => q.family === family) ?? START_QUOTA[family];
  const [familyCount, setFamilyCount] = useState<ManagerFamilyCount>(rules.lineup.families ?? 4);
  const [perFamily, setPerFamily] = useState(rules.lineup.perFamily);
  const [firstHours, setFirstHours] = useState(rules.rounds.firstHours);
  const [nextHours, setNextHours] = useState(rules.rounds.nextHours);
  const [bench, setBench] = useState(String(rules.lineup.bench));
  const families = managerFamilies({ families: familyCount });
  const places = lineupPlaces({ perFamily, families: familyCount });
  // The form as typed: the banner and the table of changes follow every keystroke (#1313).
  const [draft, setDraft] = useState<{
    check: RulesCheck;
    changes: RuleChange[];
    budget: number;
  }>();
  const live = draft?.check ?? check;
  const budget = draft?.budget ?? rules.budget;
  const reason = live.ok ? undefined : checkText(live, budget);
  const typed = (form: HTMLFormElement) => {
    const next = parseManagerRulesForm(new FormData(form)).rules;
    setDraft({
      check: checkManagerRules(next, catalogue),
      changes: changedRules(rules, next),
      budget: next.budget,
    });
  };

  return (
    <form action={action} onChange={(e) => typed(e.currentTarget)} className="flex flex-col gap-3">
      <p
        role={live.ok ? undefined : "alert"}
        className={cn(
          "rounded-card border-2 p-3 text-sm font-semibold",
          live.ok ? "border-success-text text-success-text" : "border-accent-text text-accent-text",
        )}
      >
        {checkText(live, budget)}
      </p>
      {coverage.some((c) => c.teams < COVERED_LEAGUE_SIZE) && (
        <div role="status" className="rounded-card border-2 border-border p-3 text-sm">
          <p className="font-semibold">{text.coverage.title(COVERED_LEAGUE_SIZE)}</p>
          <ul className="mt-1">
            {coverage.map((c) => (
              <li key={c.family}>
                {text.coverage.line(familyName[c.family], c.athletes, c.teams)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Section
        reason={reason}
        title={text.team}
        summary={text.blockSummary.team(rules.budget, rules.minTeamSize)}
      >
        <NumberField label={text.budget} name="budget" value={rules.budget} />
        <NumberField label={text.minTeamSize} name="minTeamSize" value={rules.minTeamSize} />
        <table className="w-full text-sm">
          <caption className="pb-1 text-left font-semibold">
            {text.quotas}
            <span className="block font-normal text-muted-foreground">{text.quotaHint}</span>
          </caption>
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="text-left font-semibold">
                {text.family}
              </th>
              {QUOTA_BOUNDS.map((bound) => (
                <th key={bound} scope="col" className="font-semibold">
                  {text.quotaBound[bound]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {families.map((family) => (
              <tr key={family}>
                <th scope="row" className="py-1 pr-1 text-left font-semibold">
                  {familyName[family]}
                </th>
                {QUOTA_BOUNDS.map((bound) => (
                  <td key={bound} className="py-1 text-center">
                    <input
                      name={`quota.${family}.${bound}`}
                      aria-label={text.quotaLabel(familyName[family], text.quotaBound[bound])}
                      defaultValue={String(quota(family)[bound])}
                      inputMode="numeric"
                      required
                      className={small}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section
        reason={reason}
        title={text.lineup}
        summary={text.blockSummary.lineup(rules.lineup.max, rules.lineup.bench)}
      >
        <Segmented
          legend={text.lineupFamilies}
          name="lineup.families"
          options={MANAGER_FAMILY_COUNTS}
          value={familyCount}
          onChange={setFamilyCount}
          label={(n) => text.familyChoice[n]}
        />
        <Segmented
          legend={text.lineupPerFamily}
          name="lineup.perFamily"
          options={PLACE_COUNTS}
          value={perFamily}
          onChange={setPerFamily}
          label={String}
        />
        <label className="flex items-center justify-between gap-3 font-semibold">
          {text.lineupBench}
          <input
            name="lineup.bench"
            value={bench}
            onChange={(e) => setBench(e.target.value)}
            inputMode="numeric"
            required
            className={`${small} w-20 shrink-0`}
          />
        </label>
        <p className="text-sm font-semibold">
          {text.lineupSummary(places.length, Number(bench) || 0)}
        </p>
        <p className="text-sm text-muted-foreground">{text.lineupHint}</p>
        <h2 className="font-game text-lg font-black uppercase">{text.preview}</h2>
        <StadiumMap
          label={text.previewLabel}
          places={places}
          spots={places.map((_, i) => (
            <EmptySpot key={i} fillable />
          ))}
        />
        <p className="text-sm text-muted-foreground">{text.newLeaguesOnly}</p>
      </Section>

      <Section
        reason={reason}
        title={text.mercato}
        summary={text.blockSummary.mercato(rules.rounds.firstHours, rules.rounds.nextHours)}
      >
        <Segmented
          legend={text.firstHours}
          name="rounds.firstHours"
          options={ROUND_HOUR_CHOICES}
          value={firstHours}
          onChange={setFirstHours}
          label={text.hours}
        />
        <Segmented
          legend={text.nextHours}
          name="rounds.nextHours"
          options={ROUND_HOUR_CHOICES}
          value={nextHours}
          onChange={setNextHours}
          label={text.hours}
        />
      </Section>

      <Section
        reason={reason}
        title={text.points}
        summary={text.blockSummary.points(rules.tablesDivisor)}
      >
        <NumberField label={text.tablesDivisor} name="tablesDivisor" value={rules.tablesDivisor} />
      </Section>

      <Section reason={reason} title={text.bonusBlock} summary={text.blockSummary.bonus}>
        <p className="font-semibold">{text.bonuses}</p>
        {MANAGER_BONUSES.map((bonus) => (
          <NumberField
            key={bonus}
            label={text.bonus[bonus]}
            name={`bonus.${bonus}`}
            value={rules.bonuses[bonus]}
          />
        ))}
      </Section>

      <Section reason={reason} title={text.pricing} summary={text.blockSummary.pricing}>
        <p className="text-sm text-muted-foreground">{text.pricingHint}</p>
        <NumberField
          label={text.curveA}
          name="pricing.curve.a"
          value={rules.pricing.curve.a}
          decimal
        />
        <NumberField
          label={text.curveB}
          name="pricing.curve.b"
          value={rules.pricing.curve.b}
          decimal
        />
        <NumberField
          label={text.curveCap}
          name="pricing.curve.cap"
          value={rules.pricing.curve.cap}
        />
        <NumberField
          label={text.minFactor}
          name="pricing.participation.minFactor"
          value={rules.pricing.participation.minFactor}
          decimal
        />
        <NumberField
          label={text.maxFactor}
          name="pricing.participation.maxFactor"
          value={rules.pricing.participation.maxFactor}
          decimal
        />
        <NumberField
          label={text.fullRate}
          name="pricing.participation.fullRate"
          value={rules.pricing.participation.fullRate}
          decimal
        />
        <NumberField
          label={text.unknownFactor}
          name="pricing.participation.unknownFactor"
          value={rules.pricing.participation.unknownFactor}
          decimal
        />
        <NumberField
          label={text.oldMarkPenalty}
          name="pricing.oldMarkPenalty"
          value={rules.pricing.oldMarkPenalty}
          decimal
        />
        <NumberField
          label={text.unfitFactor}
          name="pricing.unfitFactor"
          value={rules.pricing.unfitFactor}
          decimal
        />
      </Section>

      <Section
        reason={reason}
        title={text.competitions}
        summary={text.blockSummary.competitions(initial.competitionSlugs.length)}
      >
        {competitions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.noCompetition}</p>
        ) : (
          competitions.map((c) => (
            <label key={c.slug} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="competition"
                value={c.slug}
                defaultChecked={initial.competitionSlugs.includes(c.slug)}
                className="size-6 shrink-0 accent-primary"
              />
              <span>
                <span className="block font-semibold">{c.name}</span>
                <span className="block text-sm text-muted-foreground">{c.dates}</span>
              </span>
            </label>
          ))
        )}
      </Section>

      <section aria-label={text.changes.title} className="rounded-card border border-border p-3.5">
        <h2 className="font-bold">{text.changes.title}</h2>
        {draft && draft.changes.length > 0 ? (
          <table className="mt-1 w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="text-left font-semibold" />
                <th scope="col" className="text-right font-semibold">
                  {text.changes.before}
                </th>
                <th scope="col" className="text-right font-semibold">
                  {text.changes.after}
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.changes.map((c) => (
                <tr key={c.key}>
                  <th scope="row" className="py-1 pr-2 text-left font-normal">
                    {changeLabel(c.key)}
                  </th>
                  <td className="text-right font-mono">{shown(c.before)}</td>
                  <td className="text-right font-mono font-bold">{shown(c.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">{text.changes.none}</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{text.changes.hint}</p>
      </section>

      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {text.saved}
        </p>
      )}
    </form>
  );
}
