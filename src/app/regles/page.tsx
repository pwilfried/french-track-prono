import type { Metadata } from "next";
import Link from "next/link";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import { BackHeader } from "@/components/game/back-header";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { GOLD_POINTS } from "@/components/game/gold-points";
import { Podium } from "@/components/game/podium";
import { SECTION_TITLE } from "@/components/game/section-title";
import { RulesFold } from "@/components/rules/fold";
import { PlannedScale } from "@/components/rules/planned-scale";
import { RulesTabs } from "@/components/rules/rules-tabs";
import {
  FlairRulesBody,
  JokerRulesBody,
  MarksRulesBody,
  OddsRulesBody,
  paidRules,
} from "@/components/rules/scale-rules";
import type { Discipline } from "@/domain/discipline";
import { disciplineRulesOf } from "@/domain/discipline-rules";

import { messages } from "../messages.fr";
import { loadJokersInPlay } from "../jokers-in-play";
import { loadPlayerScale } from "../scale";
import { publicDisciplines } from "../public-data";

export const metadata: Metadata = { title: messages.rules.title };

async function loadTolerances(): Promise<Discipline[]> {
  try {
    const all = await listDisciplines({
      disciplines: publicDisciplines(),
    }).execute();
    const examples = ["100 m", "400 m", "Saut en longueur", "Saut en hauteur", "Lancer du javelot"];
    return all.filter((d) => examples.includes(d.name));
  } catch (error) {
    if (error instanceof UseCaseError) return [];
    throw error;
  }
}

/**
 * « Comment jouer » (#263, #2104): the game in a podium and two lines for a beginner, then the
 * rest (odds, marks, flair, jokers, questions) in folded blocks. Every number is read from the scale in force;
 * a change already planned is told before it starts (#1310).
 */
export default async function RulesPage() {
  const [{ scale, planned }, examples, jokers] = await Promise.all([
    loadPlayerScale("predictions"),
    loadTolerances(),
    loadJokersInPlay(),
  ]);
  // In force, like the rest: a tolerance just changed waits for the next competition (#1320).
  const tolerances = examples.map((d) => ({ ...d, ...disciplineRulesOf(scale, d.name) }));
  const t = messages.rules;
  const exact = scale["exact_slot"] ?? 0;
  const wrong = scale["wrong_place"] ?? 0;
  const bonus = scale["perfect_podium"] ?? 0;
  const paid = paidRules(scale);

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader href="/" label={t.back} title={t.title} />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-4 pb-7 leading-relaxed">
        <RulesTabs current="pronos" />

        <p>
          {t.intro} <strong>{t.introStrong}</strong>
        </p>

        <Podium
          label={t.examplePodiumLabel}
          steps={t.exampleNames.map((name, i) => ({
            key: name,
            rank: i + 1,
            name,
            score: exact > 0 ? t.examplePlace(exact) : "",
          }))}
        />

        {3 * exact + bonus + wrong > 0 && (
          <ul className="flex flex-col divide-y divide-border rounded-card border border-border bg-card">
            {3 * exact + bonus > 0 && (
              <li className="flex items-center gap-4 p-4">
                <span className={`font-game text-3xl font-black tabular-nums ${GOLD_POINTS}`}>
                  {3 * exact + bonus}
                </span>
                <p>
                  <strong>{t.perfectLead}</strong> {t.perfect(exact, bonus)}
                </p>
              </li>
            )}
            {wrong > 0 && (
              <li className="flex items-center gap-4 p-4">
                <span className={`font-game text-3xl font-black tabular-nums ${GOLD_POINTS}`}>
                  {wrong}
                </span>
                <p>
                  <strong>{t.almostLead}</strong> {t.almost}
                </p>
              </li>
            )}
          </ul>
        )}

        <PlannedScale planned={planned} />

        <p>{t.lock}</p>

        <section aria-labelledby="more" className="flex flex-col gap-3">
          <h2 id="more" className={SECTION_TITLE}>
            {t.moreTitle}
          </h2>
          <div className="rounded-card border border-border bg-card">
            {paid.odds && (
              <RulesFold id="odds" title={t.oddsTitle} hint={t.moreHints.odds}>
                <OddsRulesBody scale={scale} />
              </RulesFold>
            )}
            {paid.marks && (
              <RulesFold id="marks" title={t.marksTitle} hint={t.moreHints.marks}>
                <MarksRulesBody scale={scale} tolerances={tolerances} />
              </RulesFold>
            )}
            {paid.flair && (
              <RulesFold id="flair" title={t.flairTitle} hint={t.moreHints.flair}>
                <FlairRulesBody scale={scale} />
              </RulesFold>
            )}
            {jokers.length > 0 && (
              <RulesFold id="joker" title={t.jokerTitle} hint={t.moreHints.jokers}>
                <JokerRulesBody scale={scale} jokers={jokers} />
              </RulesFold>
            )}
            <RulesFold id="faq" title={t.faqTitle} hint={t.moreHints.faq}>
              <ul className="flex flex-col gap-2 text-sm">
                {t.faq.map((item) => (
                  <li key={item.q}>
                    <strong>{item.q}</strong> {item.a}
                  </li>
                ))}
              </ul>
            </RulesFold>
          </div>
        </section>

        <Link href="/competitions" className={GAME_ACTION_BUTTON}>
          {t.play}
        </Link>
      </div>
    </main>
  );
}
