import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { LeaguesDemo } from "@/components/shell/visitor-teaser";
import type { CompetitionScope, CompetitionVenue } from "@/domain/competition";
import type { ScoringRules } from "@/domain/scoring";

import { HowItWorks } from "./how-it-works";
import { TrialRace } from "./trial-race";

const text = messages.visitorHome;
const heading = `${PAGE_TITLE} text-2xl`;

export type VisitorHomeProps = {
  /** Where « Faire mon premier prono » leads: the sign-in, then the first open final. */
  playHref: string;
  /** The scale in force: the trial race counts with it, the steps quote it. */
  rules: ScoringRules;
  /** The next competition; null shows the empty state. */
  competition: {
    slug: string;
    scope: CompetitionScope;
    venue: CompetitionVenue;
    name: string;
    place: string;
    finals: number;
    daysLeft: number;
  } | null;
};

/**
 * The visitor's home (#439), game direction (#2101, boards/2101): a trial race to play at once,
 * then the three steps, the next competition and the leagues between friends. Rendered by the
 * server; only the race runs on the phone.
 */
export function VisitorHome({ playHref, rules, competition }: VisitorHomeProps) {
  const exactPoints = rules.exactSlot;
  const perfectPoints = 3 * rules.exactSlot + rules.perfectPodium;
  return (
    <div className="flex flex-col gap-8 text-game-ink">
      <section className="flex flex-col gap-3">
        <h1 className={`${PAGE_TITLE} text-[40px] sm:text-5xl`}>{text.title}</h1>
        <p className="text-[15px] leading-snug text-game-ink-soft">{text.intro}</p>
        <TrialRace rules={rules} playHref={playHref} />
      </section>

      <HowItWorks exactPoints={exactPoints} perfectPoints={perfectPoints} title={text.stepsTitle} />

      <section aria-labelledby="next-competition" className="flex flex-col gap-3">
        <h2 id="next-competition" className={heading}>
          {text.nextTitle}
        </h2>
        {competition ? (
          <article className="flex flex-col gap-4 rounded-2xl border border-game-edge bg-game-card p-4">
            <div className="flex items-start gap-3">
              <p className="flex size-16 shrink-0 flex-col items-center justify-center rounded-xl bg-game-gold text-game-night">
                {competition.daysLeft === 0 ? (
                  <span className="text-center text-xs font-bold leading-tight">{text.today}</span>
                ) : (
                  <>
                    <span className="font-game text-3xl font-black leading-none tabular-nums">
                      {competition.daysLeft}
                    </span>
                    <span className="text-xs font-bold">{text.days(competition.daysLeft)}</span>
                  </>
                )}
              </p>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-xs font-bold text-game-ink-soft">
                  {messages.adminCompetitions.scope[competition.scope]}
                </p>
                <h3 className="break-words font-game text-2xl font-black uppercase leading-none">
                  {competition.name}
                </h3>
                <p className="text-sm text-game-ink-soft">
                  {[
                    competition.place,
                    text.venue[competition.venue],
                    messages.start.program(competition.finals),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
            </div>
            {/* No button towards an empty list before the programme is out (#936). */}
            {competition.finals > 0 && (
              <Link
                href={`/competitions?competition=${competition.slug}`}
                className={GAME_OUTLINE_BUTTON}
              >
                {text.seeEvents}
              </Link>
            )}
          </article>
        ) : (
          <p className="rounded-2xl border border-game-edge bg-game-card p-4 text-sm text-game-ink-soft">
            {messages.start.none}
          </p>
        )}
      </section>

      <section aria-labelledby="with-friends" className="flex flex-col gap-3">
        <h2 id="with-friends" className={heading}>
          {text.friendsTitle}
        </h2>
        <p className="text-[15px] leading-snug text-game-ink-soft">{text.friends}</p>
        <LeaguesDemo />
        <Link
          href={competition ? `/ligues/creer?competition=${competition.slug}` : "/ligues/creer"}
          className={GAME_OUTLINE_BUTTON}
        >
          {text.createLeague}
        </Link>
      </section>
    </div>
  );
}
