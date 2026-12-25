"use client";

import { useActionState, useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { utcToParis } from "@/domain/competition";
import {
  frenchShortage,
  NATIONAL_TEAM_PLAYERS_MAX,
  NATIONAL_TEAM_POINTS_MAX,
  NATIONAL_TEAM_SIZE_MAX,
  type FrenchAthletes,
  type NationalTeamRules,
} from "@/domain/national-team";

import { nationalTeamAction, type NationalTeamFormState } from "./actions";

const text = messages.adminNationalTeam;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5">
      <h2 className="font-display text-xl font-bold uppercase">{title}</h2>
      {children}
    </section>
  );
}

/** The rules as typed: a field being emptied stays empty on screen. */
const typedRules = (rules: NationalTeamRules): Record<string, string> => ({
  opensOn: rules.opensOn,
  lockAt: rules.lockAt && utcToParis(rules.lockAt),
  teamSize: String(rules.teamSize),
  minPerGender: String(rules.minPerGender),
  selectionPoints: String(rules.selectionPoints),
  rareBonus: String(rules.rareBonus),
  rareBelowPercent: String(rules.rareBelowPercent),
  rareMinPlayers: String(rules.rareMinPlayers),
  ...Object.fromEntries(rules.finalPoints.map((p, i) => [`final-${i + 1}`, String(p)])),
});

/**
 * The rules of « Ma sélection » (boards/2098 overview 7): dates, team, points at the announcement
 * and in the finals, then how many French athletes the app has to pick from.
 */
export function NationalTeamForm({
  slug,
  initial,
  french,
}: {
  slug: string;
  initial: NationalTeamRules;
  french: FrenchAthletes;
}) {
  const [state, action] = useActionState<NationalTeamFormState, FormData>(nationalTeamAction, {});
  // Controlled fields: React empties a form after its action, a refused draft must stay on screen.
  const [values, setValues] = useState(() => typedRules(initial));
  const field = (name: string, label: string, input: React.ComponentProps<"input">) => (
    <label key={name} className="flex min-w-0 flex-col justify-end gap-1 text-sm font-semibold">
      {label}
      <input
        name={name}
        value={values[name]}
        onChange={(e) => setValues({ ...values, [name]: e.target.value })}
        {...input}
        className={`min-h-12 w-full min-w-0 rounded-xl border-2 border-border bg-background px-3 text-base font-normal ${input.type === "number" ? "font-mono" : ""}`}
      />
    </label>
  );
  const number = (name: string, label: string, min: number, max: number) =>
    field(name, label, { type: "number", inputMode: "numeric", min, max, step: 1 });
  const short = frenchShortage(
    { teamSize: Number(values.teamSize), minPerGender: Number(values.minPerGender) },
    french,
  );
  return (
    // No browser check: its message is not ours; the domain says which rule does not hold.
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      <p>{text.intro}</p>
      <Section title={text.datesTitle}>
        {/* One column on a phone: a date with its time does not fit half of 320 px. */}
        <div className="grid gap-3 sm:grid-cols-2">
          {field("opensOn", text.opensOn, { type: "date" })}
          {field("lockAt", text.lockAt, { type: "datetime-local" })}
        </div>
        <p className="text-sm text-muted-foreground">{text.lockHelp}</p>
      </Section>
      <Section title={text.teamTitle}>
        <div className="grid grid-cols-2 gap-3">
          {number("teamSize", text.teamSize, 1, NATIONAL_TEAM_SIZE_MAX)}
          {number("minPerGender", text.minPerGender, 0, NATIONAL_TEAM_SIZE_MAX / 2)}
        </div>
      </Section>
      <Section title={text.announcementTitle}>
        {number("selectionPoints", text.selectionPoints, 0, NATIONAL_TEAM_POINTS_MAX)}
        <div className="grid grid-cols-2 gap-3">
          {number("rareBonus", text.rareBonus, 0, NATIONAL_TEAM_POINTS_MAX)}
          {number("rareBelowPercent", text.rareBelowPercent, 1, 100)}
        </div>
        {number("rareMinPlayers", text.rareMinPlayers, 1, NATIONAL_TEAM_PLAYERS_MAX)}
      </Section>
      <Section title={text.finalsTitle}>
        <div className="grid grid-cols-4 gap-2">
          {initial.finalPoints.map((_, i) =>
            number(`final-${i + 1}`, text.place(i + 1), 0, NATIONAL_TEAM_POINTS_MAX),
          )}
        </div>
        <p className="text-sm text-muted-foreground">{text.relays}</p>
      </Section>
      <section
        aria-labelledby="french-athletes"
        className={`flex flex-col gap-2 rounded-card border-2 bg-card p-3.5 ${short ? "border-accent-text" : "border-secondary"}`}
      >
        <h2 id="french-athletes" className="font-bold">
          {text.french(french.women + french.men)}
        </h2>
        <p className="text-sm">
          {text.frenchByGender(french.women, french.men)} {text.frenchHelp}
        </p>
        {short && (
          <p className="text-sm font-semibold text-accent-text">{messages.errors[short]}</p>
        )}
        {/* In a new tab: what is typed above stays. */}
        <a
          href="/admin/athletes?pays=FRA"
          target="_blank"
          rel="noopener"
          className="flex min-h-12 items-center justify-center rounded-full border-2 border-border px-4 text-center font-bold"
        >
          <span>
            {text.seeFrench} <span className="sr-only">{text.newTab}</span>
          </span>
        </a>
      </section>
      {state.error && (
        <p
          role="alert"
          className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
        >
          {state.error}
        </p>
      )}
      {state.saved && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.saved}
        </p>
      )}
      <SubmitButton intent="publish" pendingLabel={text.publishing}>
        {text.publish}
      </SubmitButton>
      <SubmitButton intent="save" variant="outline" pendingLabel={text.saving}>
        {text.save}
      </SubmitButton>
    </form>
  );
}
