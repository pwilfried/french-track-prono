import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import { ChipStatus } from "@/components/ui/chip-status";
import { TIME_ZONE } from "@/domain/competition";
import { countdown, splitDuration } from "@/domain/countdown";
import { sameDayWhen, type NextAction } from "@/domain/home";
import { cn } from "@/lib/utils";

const text = messages.playerHome.action;
/** Light blue on the FrenchTrack blue, the same in both themes (AA). */
const soft = "text-[#d9e4f5]";
const eyebrow = `text-xs font-bold uppercase tracking-wide ${soft}`;

const day = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});
const laterDay = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  timeZone: "UTC",
});
const time = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

export type ActionCompetition = { slug: string; name: string; place: string; finals: number };

export type NextActionCardProps = {
  action: NextAction<ActionCompetition>;
  /** The player has never predicted: « Ton premier prono » instead of « À toi de jouer ». */
  firstPrediction: boolean;
  /** The competition of the shown final, for the link to its other finals. */
  competitionSlug: string;
  now: Date;
};

/**
 * « Ta prochaine action » (#526): the open final to predict, the closest to its lock, else the next
 * final waiting for its rounds (#3145) or competition to come. One card, on the FrenchTrack blue.
 */
export function NextActionCard({
  action,
  firstPrediction,
  competitionSlug,
  now,
}: NextActionCardProps) {
  return (
    <section
      aria-labelledby="next-action-label"
      className="flex flex-col gap-3.5 rounded-card bg-brand p-4 text-brand-foreground"
    >
      <h2 id="next-action-label" className="sr-only">
        {text.label}
      </h2>
      {action.kind === "predict" ? (
        <Predict
          {...action}
          firstPrediction={firstPrediction}
          competitionSlug={competitionSlug}
          now={now}
        />
      ) : action.kind === "waiting" ? (
        <Waiting {...action} competitionSlug={competitionSlug} />
      ) : (
        <Coming {...action} />
      )}
    </section>
  );
}

function Predict({
  final,
  sameDay,
  firstPrediction,
  competitionSlug,
  now,
}: Extract<NextAction<ActionCompetition>, { kind: "predict" }> & {
  firstPrediction: boolean;
  competitionSlug: string;
  now: Date;
}) {
  const left = countdown(now, final.lockAt);
  const starts = new Date(final.startsAt);
  const when = sameDayWhen(final.startsAt, now);
  const whenText =
    when.when === "later"
      ? text.sameDayWhen.later(laterDay.format(new Date(`${when.day}T12:00:00Z`)))
      : text.sameDayWhen[when.when];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={eyebrow}>{firstPrediction ? text.firstPrediction : text.yourTurn}</span>
        {left.phase === "open" ? (
          <ChipStatus tone={left.level === "far" ? "brand" : "gold"} className="tabular-nums">
            {text.locksIn(messages.countdown.duration(splitDuration(left.remainingSeconds)))}
          </ChipStatus>
        ) : null}
      </div>
      <h3 className="font-display text-[26px] font-extrabold leading-tight break-words">
        {messages.events.name(final.discipline, final.gender)}
      </h3>
      <p className={cn("text-sm", soft)}>
        {text.startsAt(day.format(starts), time.format(starts))}
      </p>
      <Link href={`/epreuves/${final.slug}`} className={cn(buttonVariants(), "w-full")}>
        {text.play}
      </Link>
      {sameDay > 0 ? (
        <Link
          href={`/competitions?competition=${encodeURIComponent(competitionSlug)}`}
          className="inline-flex min-h-11 items-center self-center text-sm font-bold text-white underline underline-offset-4"
        >
          {text.sameDay(sameDay, whenText)}
        </Link>
      ) : null}
    </>
  );
}

function Waiting({
  final,
  competitionSlug,
}: Extract<NextAction<ActionCompetition>, { kind: "waiting" }> & { competitionSlug: string }) {
  const starts = new Date(final.startsAt);
  return (
    <>
      <span className={eyebrow}>{text.waiting}</span>
      <h3 className="font-display text-[26px] font-extrabold leading-tight break-words">
        {messages.events.name(final.discipline, final.gender)}
      </h3>
      <p className={cn("text-sm", soft)}>
        {text.waitingStart(day.format(starts), time.format(starts))}{" "}
        {messages.errors.ROUND_NOT_READY}
      </p>
      <Programme competitionSlug={competitionSlug} />
    </>
  );
}

function Programme({ competitionSlug }: { competitionSlug: string }) {
  return (
    <Link
      href={`/competitions/${competitionSlug}`}
      className={cn(
        buttonVariants({ variant: "outline" }),
        "w-full border-white/70 text-white hover:bg-white/10",
      )}
    >
      {text.programme}
    </Link>
  );
}

function Coming({
  competition,
  daysLeft,
}: Extract<NextAction<ActionCompetition>, { kind: "competition" }>) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={eyebrow}>{text.nextCompetition}</span>
        <ChipStatus tone="gold" className="tabular-nums">
          {messages.start.inDays(daysLeft)}
        </ChipStatus>
      </div>
      <h3 className="font-display text-[26px] font-extrabold leading-tight break-words">
        {competition.name}
      </h3>
      <p className={cn("text-sm", soft)}>
        {[competition.place, text.finals(competition.finals)].filter(Boolean).join(", ")}
      </p>
      <Programme competitionSlug={competition.slug} />
    </>
  );
}
