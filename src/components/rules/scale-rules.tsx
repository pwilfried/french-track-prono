import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { Discipline } from "@/domain/discipline";
import { jokerValuesOf } from "@/domain/joker-values";
import type { PredictionJoker } from "@/domain/league-jokers";

const t = messages.rules;
const ODDS_EXAMPLE = 2.5;

/** A titled part of the rules, labelled by its heading. */
export function RulesSection({
  id,
  title,
  level = 2,
  children,
}: {
  id: string;
  title: string;
  level?: 2 | 3;
  children: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <Heading
        id={id}
        className={level === 2 ? "font-display text-xl font-extrabold" : "text-lg font-extrabold"}
      >
        {title}
      </Heading>
      {children}
    </section>
  );
}

type Scale = Record<string, number>;
type Tolerances = Pick<Discipline, "name" | "tolerance" | "unit">[];

const rule = (scale: Scale, key: string) => scale[key] ?? 0;

/** The parts of the rules that still give points: one switched off (0) is not explained. */
export function paidRules(scale: Scale) {
  const paid = (...keys: string[]) => keys.some((key) => rule(scale, key) > 0);
  return {
    odds: paid("odds_exact", "odds_one_off", "odds_two_off"),
    marks: paid("mark_exact", "mark_near"),
    flair: paid("flair_bonus"),
  };
}

/** The podium rule and its worked example (the total comes from the scale). */
export function PodiumRulesBody({ scale }: { scale: Scale }) {
  const r = (key: string) => rule(scale, key);
  const example = t.podiumExample(r("exact_slot"), r("perfect_podium"));
  return (
    <>
      <p>{t.podium(r("exact_slot"), r("wrong_place"), r("perfect_podium"))}</p>
      {example && <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm">{example}</p>}
    </>
  );
}

/** The odds rule, « Autre athlète » and the worked example (rounded as in the scoring). */
export function OddsRulesBody({ scale }: { scale: Scale }) {
  const r = (key: string) => rule(scale, key);
  return (
    <>
      <p>{t.odds(r("odds_exact"), r("odds_one_off"), r("odds_two_off"))}</p>
      <p>{t.other}</p>
      {r("odds_exact") > 0 && (
        <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm">
          {t.oddsExample(
            ODDS_EXAMPLE.toFixed(2).replace(".", ","),
            r("odds_exact"),
            ODDS_EXAMPLE * r("odds_exact"),
            Math.round(ODDS_EXAMPLE * r("odds_exact")),
          )}
        </p>
      )}
    </>
  );
}

/** The marks rule, with the example tolerances when given. */
export function MarksRulesBody({
  scale,
  tolerances = [],
}: {
  scale: Scale;
  tolerances?: Tolerances;
}) {
  return (
    <>
      <p>{t.marks(rule(scale, "mark_exact"), rule(scale, "mark_near"))}</p>
      {tolerances.length > 0 && (
        <div className="rounded-2xl border border-border p-3.5">
          <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {t.tolerancesTitle}
          </h3>
          <dl className="flex flex-col gap-1 text-sm">
            {tolerances.map((d) => (
              <div key={d.name} className="flex justify-between gap-3">
                <dt>{d.name}</dt>
                <dd className="font-mono font-bold">
                  {messages.picker.tolerance(d.tolerance, d.unit)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </>
  );
}

/** The league jokers: the rule, then every joker turned on with its explanation. */
export function JokerRulesBody({
  scale,
  jokers,
}: {
  scale: Scale;
  jokers: readonly PredictionJoker[];
}) {
  const explain = messages.leagueJokers.explain(jokerValuesOf(scale));
  return (
    <>
      <p>{t.joker}</p>
      <dl className="flex flex-col gap-1.5 text-sm">
        {jokers.map((joker) => (
          <div key={joker}>
            <dt className="inline font-bold">{messages.leagueJokers.name[joker]} : </dt>
            <dd className="inline">{explain[joker]}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** The coup de flair rule. */
export function FlairRulesBody({ scale }: { scale: Scale }) {
  const r = (key: string) => rule(scale, key);
  return <p>{t.flair(r("flair_bonus"), r("flair_threshold"), r("flair_min_players"))}</p>;
}

/**
 * The scale explained (#263, #703): podium, odds, marks, league jokers, coup de flair, with the current
 * points. The bodies above are the one source for the rules sheet of the podium picker and the
 * folded blocks of « Comment jouer » (#2104).
 */
export function ScaleRules({
  scale,
  jokers,
  tolerances = [],
  level = 2,
  idPrefix = "",
}: {
  /** The stored scale, by rule key (see app/scale.ts). */
  scale: Scale;
  /** The league jokers turned on (see app/jokers-in-play.ts). */
  jokers: readonly PredictionJoker[];
  /** Example tolerances, listed under the marks. */
  tolerances?: Tolerances;
  /** Heading level of each section: 2 on the page, 3 in the sheet (under its title). */
  level?: 2 | 3;
  /** Keeps the section ids unique when the rules sit inside another page. */
  idPrefix?: string;
}) {
  const id = (name: string) => `${idPrefix}${name}`;
  const paid = paidRules(scale);
  return (
    <>
      <RulesSection id={id("podium")} title={t.podiumTitle} level={level}>
        <PodiumRulesBody scale={scale} />
      </RulesSection>

      {paid.odds && (
        <RulesSection id={id("odds")} title={t.oddsTitle} level={level}>
          <OddsRulesBody scale={scale} />
        </RulesSection>
      )}

      {paid.marks && (
        <RulesSection id={id("marks")} title={t.marksTitle} level={level}>
          <MarksRulesBody scale={scale} tolerances={tolerances} />
        </RulesSection>
      )}

      {jokers.length > 0 && (
        <RulesSection id={id("joker")} title={t.jokerTitle} level={level}>
          <JokerRulesBody scale={scale} jokers={jokers} />
        </RulesSection>
      )}

      {paid.flair && (
        <RulesSection id={id("flair")} title={t.flairTitle} level={level}>
          <FlairRulesBody scale={scale} />
        </RulesSection>
      )}
    </>
  );
}
