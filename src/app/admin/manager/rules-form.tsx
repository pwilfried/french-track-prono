"use client";

import { useActionState, useState, type ReactNode } from "react";

import type { ManagerRuleSet } from "@/application/manager-rules";
import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { EmptySpot, StadiumMap } from "@/components/manager/stadium";
import { lineupPlaces } from "@/domain/manager-lineup";
import {
  MANAGER_BONUSES,
  MANAGER_FAMILY_COUNTS,
  MAX_PLACES_PER_FAMILY,
  managerFamilies,
  type ManagerFamily,
  type ManagerFamilyCount,
  type TeamQuota,
} from "@/domain/manager-rules";
import { cn } from "@/lib/utils";

import { saveManagerRulesAction, type ManagerRulesState } from "./actions";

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
  options: T[];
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5">
      <legend className="px-1 text-sm font-boldr text-muted-foreground">{title}</legend>
      {children}
    </fieldset>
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
  competitions,
}: {
  initial: ManagerRuleSet;
  competitions: CompetitionChoice[];
}) {
  const [state, action] = useActionState<ManagerRulesState, FormData>(saveManagerRulesAction, {});
  const { rules } = initial;
  const quota = (family: ManagerFamily) =>
    rules.quotas.find((q) => q.family === family) ?? START_QUOTA[family];
  const [familyCount, setFamilyCount] = useState<ManagerFamilyCount>(rules.lineup.families ?? 4);
  const [perFamily, setPerFamily] = useState(rules.lineup.perFamily);
  const [bench, setBench] = useState(String(rules.lineup.bench));
  const families = managerFamilies({ families: familyCount });
  const places = lineupPlaces({ perFamily, families: familyCount });

  return (
    <form action={action} className="flex flex-col gap-4">
      <Section title={text.team}>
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

      <Section title={text.lineup}>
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

      <Section title={text.mercato}>
        <NumberField
          label={text.firstHours}
          name="rounds.firstHours"
          value={rules.rounds.firstHours}
        />
        <NumberField
          label={text.longRounds}
          name="rounds.longRounds"
          value={rules.rounds.longRounds}
        />
        <NumberField
          label={text.nextHours}
          name="rounds.nextHours"
          value={rules.rounds.nextHours}
        />
      </Section>

      <Section title={text.points}>
        <NumberField label={text.tablesDivisor} name="tablesDivisor" value={rules.tablesDivisor} />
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

      <Section title={text.pricing}>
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
          label={text.lastSeasonWeight}
          name="pricing.participation.lastSeasonWeight"
          value={rules.pricing.participation.lastSeasonWeight}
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

      <Section title={text.season}>
        <p className="font-semibold">{text.competitions}</p>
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
      <SubmitButton pendingLabel={text.saving}>{text.save}</SubmitButton>
    </form>
  );
}
