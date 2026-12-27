import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import {
  Bolt,
  Bomb,
  Cards,
  Cross,
  Crown,
  Cup,
  Door,
  Flame,
  Laurel,
  Medal,
  Mirror,
  Stopwatch,
  Swap,
  Target,
} from "@/components/game/icons";
import { ChipStatus, type ChipTone } from "@/components/ui/chip-status";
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
  jokers_changed: "brand",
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
  if (trophy.updated) return text.text.podium_updated;
  const podium = trophy.podium
    ?.map((step) => `${text.medals[step.metal]} ${step.pseudo}`)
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

/** The line icon of each kind of moment (#1751). */
const KIND_ICON: Record<MomentKind, typeof Cup> = {
  perfect_podium: Target,
  new_leader: Crown,
  duel_result: Bolt,
  mercato_win: Swap,
  badge: Medal,
  streak: Flame,
  trophy: Cup,
  member_left: Door,
  personal_best: Flame,
  express_transfer: Swap,
  sabotage: Bomb,
  mirror: Mirror,
  sabotage_missed: Cross,
  jokers_changed: Cards,
};

/** The line icon of a trophy moment, by trophy. */
const TROPHY_ICON: Record<NonNullable<FeedMoment["trophy"]>["kind"], typeof Cup> = {
  league: Cup,
  manager: Cup,
  chrono: Stopwatch,
  record: Laurel,
};

/** The icon of a moment: the one of its trophy for a trophy moment. */
export function MomentGlyph({
  kind,
  trophy,
}: {
  kind: MomentKind;
  trophy?: FeedMoment["trophy"] | null;
}) {
  const Glyph = trophy ? TROPHY_ICON[trophy.kind] : KIND_ICON[kind];
  return <Glyph />;
}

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
    case "jokers_changed":
      return text.text.jokers_changed(
        moment.pseudo,
        (moment.jokers?.added ?? []).map((j) => messages.leagueJokers.name[j]),
        (moment.jokers?.removed ?? []).map((j) => messages.leagueJokers.name[j]),
      );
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

/** The sentence with the player's pseudo in bold (#2354); unchanged when it does not appear. */
function boldPseudo(sentence: string, pseudo: string): ReactNode {
  const at = pseudo ? sentence.indexOf(pseudo) : -1;
  if (at < 0) return sentence;
  return (
    <>
      {sentence.slice(0, at)}
      <strong className="font-extrabold">{pseudo}</strong>
      {sentence.slice(at + pseudo.length)}
    </>
  );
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
 * cut; a mirror in green, the leader's points and its bonus.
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
          // What the card added then: its value may have changed since (#1311).
          moment.points - moment.leaderPoints,
          moment.points,
        )}
      </p>
    );
  return null;
}

/** The drawn icon of a moment (the community notices), in its round badge. */
export function MomentIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-xl"
    >
      {children}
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
        {!game && (
          <MomentIcon>
            <MomentGlyph kind={moment.kind} trophy={moment.trophy} />
          </MomentIcon>
        )}
        {game && moment.outfit && !moment.trophy?.updated && (
          <Bib number={String(moment.outfit.number)} band={moment.outfit.color} size="md" />
        )}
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
            {!game && moment.outfit && !moment.trophy?.updated && (
              <Bib number={String(moment.outfit.number)} band={moment.outfit.color} size="sm" />
            )}
            <span className="min-w-0 break-words">
              {boldPseudo(momentText(moment), moment.pseudo)}
            </span>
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
