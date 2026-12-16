import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { ChipStatus, type ChipTone } from "@/components/ui/chip-status";
import { MIRROR_BONUS } from "@/domain/league-jokers";
import type { FeedMoment, FeedTrophy, MomentKind } from "@/domain/league-moments";

const text = messages.leagues.feed;

const TONE: Record<MomentKind, ChipTone> = {
  perfect_podium: "gold",
  new_leader: "brand",
  duel_result: "brand",
  mercato_win: "ghost",
  badge: "gold",
  streak: "ok",
  trophy: "gold",
  member_left: "ghost",
  personal_best: "gold",
  express_transfer: "ok",
  sabotage: "hot",
  mirror: "ok",
  sabotage_missed: "ghost",
};

/** « Guépard d'or », « Lièvre d'argent »: the statuette of a podium trophy, as the showcase says. */
function statuetteOf(trophy: FeedTrophy): string {
  const gold = trophy.podium?.[0]?.metal ?? "gold";
  const base =
    trophy.kind === "league" && trophy.animal
      ? messages.band.animals[trophy.animal]
      : messages.trophies.kinds[trophy.kind].name;
  return `${base} ${messages.band.metals[gold]}`;
}

/** The sentence of a trophy moment (#1134). */
function trophyText(pseudo: string, trophy: FeedTrophy): string {
  const podium = trophy.podium
    ?.map((step) => `${step.pseudo} ${text.medals[step.metal]}`)
    .join(" ");
  return text.text.trophy(
    pseudo,
    trophy.kind,
    statuetteOf(trophy),
    trophy.points ?? null,
    podium ?? null,
  );
}

/** The chip of a moment on the game direction: gold, red or green, or night for the quiet ones. */
const GAME_CHIP: Record<ChipTone, string> = {
  neutral: "bg-game-nav text-game-ink",
  ghost: "bg-game-nav text-game-ink",
  brand: "bg-game-nav text-game-ink",
  gold: "bg-game-gold text-game-night",
  ok: "bg-game-win text-game-night",
  hot: "bg-game-action text-white",
};

/** The emoji of a moment: the one of its trophy for a trophy moment. */
const emojiOf = (moment: FeedMoment) =>
  moment.trophy ? text.trophyEmoji[moment.trophy.kind] : text.emoji[moment.kind];

/** Where a league joker was played (#1262): the event and the competition, when known. */
const whereOf = (moment: FeedMoment) =>
  text.jokerWhere(
    moment.event ? messages.events.name(moment.event.discipline, moment.event.gender) : null,
    moment.competitionName ?? null,
  );

/** The sentence of a moment, written from its facts: no text is ever stored (#671). */
function momentText(moment: FeedMoment): string {
  switch (moment.kind) {
    case "perfect_podium":
      return text.text.perfect_podium(
        moment.pseudo,
        moment.event ? messages.events.name(moment.event.discipline, moment.event.gender) : null,
      );
    case "new_leader":
      return text.text.new_leader(moment.pseudo);
    case "duel_result":
      return text.text.duel_result(
        moment.pseudo,
        moment.otherPseudo ?? null,
        moment.scores ?? null,
      );
    case "mercato_win":
      return text.text.mercato_win(
        moment.pseudo,
        moment.athletes?.length ?? 0,
        moment.round ?? null,
        moment.price ?? 0,
      );
    case "badge":
      return text.text.badge(
        moment.pseudo,
        moment.badge ? messages.badges[moment.badge].name : null,
        moment.level ? messages.badgeLevels.in[moment.level] : null,
      );
    case "streak":
      return text.text.streak(moment.pseudo, moment.length ?? null);
    case "member_left":
      return text.text.member_left(moment.pseudo, moment.removed ?? false);
    case "personal_best":
      return text.text.personal_best(moment.pseudo, moment.athlete ?? null);
    case "express_transfer":
      return text.text.express_transfer(
        moment.pseudo,
        moment.athlete ?? null,
        moment.released ?? null,
      );
    case "sabotage":
      return text.text.sabotage(moment.pseudo, moment.otherPseudo ?? null, whereOf(moment));
    case "mirror":
      return text.text.mirror(moment.pseudo, whereOf(moment));
    case "sabotage_missed":
      return text.text.sabotage_missed(moment.otherPseudo ?? null);
    case "trophy":
      return moment.trophy
        ? trophyText(moment.pseudo, moment.trophy)
        : text.text.trophy(
            moment.pseudo,
            "league",
            messages.trophies.kinds.league.name,
            null,
            null,
          );
  }
}

/** The athletes won in a mercato round, folded under the sentence: names and prices (#979). */
function MercatoAthletes({ athletes }: { athletes: { name: string; price: number }[] }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
        {text.athletes}
        <span
          aria-hidden="true"
          className="transition-transform group-open:rotate-90 motion-reduce:transition-none"
        >
          ›
        </span>
      </summary>
      <ul className="flex flex-col gap-1 pt-1">
        {athletes.map((athlete, i) => (
          <li
            key={`${athlete.name}:${i}`}
            className="flex min-w-0 items-baseline justify-between gap-3 text-sm"
          >
            <span className="min-w-0 break-words">{athlete.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {text.credits(athlete.price)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * The points a league joker made (#1262): a sabotage in pink, the target's points struck then
 * halved; a mirror in green, the leader's points + 5.
 */
function JokerPoints({ moment }: { moment: FeedMoment }) {
  if (moment.points === undefined) return null;
  if (moment.kind === "sabotage" && moment.before !== undefined)
    return (
      <p className="min-w-0 break-words rounded-xl bg-primary-soft px-2.5 py-1.5 text-sm font-semibold text-primary-ink">
        {moment.otherPseudo && <>{moment.otherPseudo} </>}
        <span className="sr-only">{text.sabotaged.before} </span>
        <s className="font-mono tabular-nums">{text.sabotaged.points(moment.before)}</s>{" "}
        <span aria-hidden="true">{text.sabotaged.arrow}</span>{" "}
        <span className="font-mono tabular-nums">{text.sabotaged.points(moment.points)}</span>
      </p>
    );
  if (moment.kind === "mirror" && moment.leaderPoints !== undefined)
    return (
      <p className="min-w-0 break-words rounded-xl bg-success-soft px-2.5 py-1.5 text-sm font-semibold text-success-ink">
        {text.mirrored(
          moment.leaderPoints,
          moment.otherPseudo ?? null,
          MIRROR_BONUS,
          moment.points,
        )}
      </p>
    );
  return null;
}

/** The emoji of a moment, in its round badge: the same on every card of a feed. */
export function MomentIcon({ emoji }: { emoji: string }) {
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-xl"
    >
      {emoji}
    </span>
  );
}

/**
 * One moment of the feed of a league: its label, the player's bib, the sentence; under it,
 * `children` (the reactions, #672). Outside the league (the community block of the home, #673),
 * `leagueName` says which league it is from.
 */
export function MomentCard({
  moment,
  leagueName,
  game = false,
  children,
}: {
  /** The game direction (#1624): a card on the game colours, no emoji badge. */
  game?: boolean;
  moment: FeedMoment;
  leagueName?: string;
  children?: ReactNode;
}) {
  return (
    <article
      className={
        game
          ? "flex flex-col gap-3 rounded-3xl bg-game-card px-4 py-3.5 text-game-ink ring-1 ring-game-edge"
          : "flex flex-col gap-3 rounded-2xl border border-border bg-card px-3.5 py-3"
      }
    >
      <div className="flex items-start gap-3">
        {!game && <MomentIcon emoji={emojiOf(moment)} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {game ? (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-extrabold whitespace-nowrap ${GAME_CHIP[TONE[moment.kind]]}`}
              >
                {text.label[moment.kind]}
              </span>
            ) : (
              <ChipStatus tone={TONE[moment.kind]}>{text.label[moment.kind]}</ChipStatus>
            )}
            {leagueName && (
              <span
                className={`min-w-0 break-words text-xs font-semibold ${game ? "text-game-ink-soft" : "text-muted-foreground"}`}
              >
                {leagueName}
              </span>
            )}
          </div>
          <p className={`flex min-w-0 items-start gap-2 ${game ? "text-base" : "text-sm"}`}>
            {moment.bib && (
              <Bib number={String(moment.bib.number)} band={moment.bib.color} size="sm" />
            )}
            <span className="min-w-0 break-words">{momentText(moment)}</span>
          </p>
          <JokerPoints moment={moment} />
          {moment.athletes && moment.athletes.length > 0 && (
            <MercatoAthletes athletes={moment.athletes} />
          )}
        </div>
      </div>
      {children}
    </article>
  );
}
