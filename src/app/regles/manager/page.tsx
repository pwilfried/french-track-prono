import type { Metadata } from "next";
import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { getPublicManagerRules, type PublicManagerRules } from "@/application/manager-rules";
import { BackHeader } from "@/components/game/back-header";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { SECTION_TITLE } from "@/components/game/section-title";
import { BonusTable } from "@/components/manager/bonus-table";
import { familyList } from "@/components/manager/family-list";
import { EmptySpot, StadiumMap } from "@/components/manager/stadium";
import { RulesFold } from "@/components/rules/fold";
import { PlannedScale } from "@/components/rules/planned-scale";
import { RulesTabs } from "@/components/rules/rules-tabs";
import { lineupPlaces } from "@/domain/manager-lineup";
import { createPublicSupabaseClient, createSupabaseManagerRuleRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { loadPlayerScale } from "../../scale";

export const metadata: Metadata = { title: messages.rules.manager.title };

/** The general rules in force; null when they cannot be read (the page says so). Public: no league, no player. */
async function loadRules(): Promise<PublicManagerRules | null> {
  try {
    return await getPublicManagerRules({
      rules: createSupabaseManagerRuleRepository(createPublicSupabaseClient()),
    }).execute();
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-2 rounded-card border border-border bg-card p-4">
      <h3 className="font-bold">{title}</h3>
      {children}
    </li>
  );
}

/**
 * « Comment jouer », Manager tab (#2105): three steps, then the rest in folded blocks. Budget,
 * team, families, places, bench, divisor and bonuses are the rules in force; each league keeps
 * those of its creation, and its « Règles de la ligue » sheet stays the reference. The texts are
 * those of the sheet (`messages.manager`). A joker value about to change is told first (#2377).
 */
export default async function ManagerRulesPage() {
  const [rules, { planned }] = await Promise.all([loadRules(), loadPlayerScale("manager")]);
  const t = messages.rules.manager;
  const m = messages.manager;

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader href="/" label={messages.rules.back} title={messages.rules.title} />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-4 pb-7 leading-relaxed">
        <RulesTabs current="manager" />

        {rules === null ? (
          <p role="alert" className="rounded-card bg-muted p-4 text-sm font-semibold">
            {t.unavailable}
          </p>
        ) : (
          <>
            <p>{t.intro}</p>
            <PlannedScale planned={planned} />

            <section aria-labelledby="manager-steps" className="flex flex-col gap-3">
              <h2 id="manager-steps" className={SECTION_TITLE}>
                {t.stepsTitle}
              </h2>
              <ol className="flex flex-col gap-3">
                <Step title={t.recruitTitle}>
                  <p>{t.recruit(rules.budget, rules.minTeamSize)}</p>
                </Step>
                <Step title={t.lineupTitle}>
                  <p>
                    {t.lineup(
                      rules.lineup.max,
                      rules.lineup.perFamily,
                      rules.lineup.bench,
                      familyList(rules.lineup),
                    )}
                  </p>
                  <StadiumMap
                    label={t.stadiumLabel}
                    places={lineupPlaces(rules.lineup)}
                    spots={lineupPlaces(rules.lineup).map((place, i) => (
                      <EmptySpot key={`${place}-${i}`} fillable />
                    ))}
                  />
                </Step>
                <Step title={t.duelsTitle}>
                  <p>{t.duels}</p>
                </Step>
              </ol>
            </section>

            <p className="text-sm text-muted-foreground">{t.leagueNote}</p>

            <section aria-labelledby="manager-more" className="flex flex-col gap-3">
              <h2 id="manager-more" className={SECTION_TITLE}>
                {t.moreTitle}
              </h2>
              <div className="rounded-card border border-border bg-card">
                <RulesFold id="format" title={t.formatTitle} hint={t.moreHints.format}>
                  <ul className="flex flex-col gap-2 text-sm">
                    {t.formatBody.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </RulesFold>
                <RulesFold id="points" title={t.pointsTitle} hint={t.moreHints.points}>
                  <p className="text-sm">{m.tables(rules.tablesDivisor)}</p>
                  <BonusTable bonuses={rules.bonuses} />
                  <p className="text-sm font-semibold">{m.noPredictions}</p>
                </RulesFold>
                <RulesFold
                  id="substitutes"
                  title={t.substitutesTitle}
                  hint={t.moreHints.substitutes}
                >
                  <ul className="flex flex-col gap-2 text-sm">
                    <li>{m.forfeitRule}</li>
                    <li>{m.tacticalRule}</li>
                    <li>{m.substituteRule}</li>
                  </ul>
                </RulesFold>
                <RulesFold id="forgotten" title={t.forgottenTitle} hint={t.moreHints.forgotten}>
                  <ul className="flex flex-col gap-2 text-sm">
                    <li>{m.forgotten}</li>
                    <li>{m.reserve}</li>
                    <li>{m.discipline}</li>
                  </ul>
                </RulesFold>
              </div>
            </section>
          </>
        )}

        <Link href="/manager" className={GAME_ACTION_BUTTON}>
          {t.createLink}
        </Link>
      </div>
    </main>
  );
}
