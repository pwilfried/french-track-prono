"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { SECTION_TITLE } from "@/components/game/section-title";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { JokerCard } from "@/components/game/joker-card";
import type { JokerArtKind } from "@/components/game/joker-art";
import { Animal } from "@/components/band/animal";
import { buttonVariants } from "@/components/ui/button";
import { formatMark, type MarkUnit } from "@/domain/discipline";
import {
  isManagerJoker,
  MANAGER_JOKERS,
  NEW_MANAGER_JOKERS,
  type ManagerJoker,
  type ManagerJokerEffect,
  type ManagerJokerHand,
  type ScoutReport,
} from "@/domain/manager-jokers";
import type { Animal as AnimalName } from "@/domain/band";
import { MANAGER_FAMILIES, type ManagerFamily } from "@/domain/manager-rules";
import { cn } from "@/lib/utils";

const text = messages.managerJokers;
const common = messages.leagueJokers;
const heading = SECTION_TITLE;

/** The jokers of a Manager league, each with what it does (#1091): read only. */
export function ManagerJokerList({ jokers }: { jokers: readonly ManagerJoker[] }) {
  if (jokers.length === 0)
    return <p className="text-sm text-muted-foreground">{common.createEmpty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {jokers.map((joker) => (
        <li key={joker} className="rounded-2xl bg-gold-soft px-3.5 py-2.5 text-gold-ink">
          <span className="block font-extrabold">{text.name[joker]}</span>
          <span className="block text-sm">{text.explain[joker]}</span>
        </li>
      ))}
    </ul>
  );
}

/** An athlete of the player's team, as the jokers need them. */
export type JokerAthlete = { athleteId: string; name: string; family: ManagerFamily | null };

/** The joker the player plays on the matchday, with its target. */
export type MatchdayJoker = {
  kind: ManagerJoker;
  athleteId: string | null;
  replacedId: string | null;
  coached: boolean;
};

export type JokerAnswer = Promise<{ error?: ErrorCode }>;

/** A starter's personal best in their discipline, for « Record perso » (#1250); null: none known. */
export type StarterRecordView = {
  athleteId: string;
  record: { value: number; unit: MarkUnit } | null;
};

/** A joker that needs an athlete, and the athletes it may aim at. */
type Target = "captain" | "false_start" | "extended_bench" | "personal_best";
const hasTarget = (kind: ManagerJoker | null): kind is Target =>
  kind === "captain" ||
  kind === "false_start" ||
  kind === "extended_bench" ||
  kind === "personal_best";

/** « 11,02 s », « 8,12 m », « 8125 pts »: a record as the athlete page writes it. */
const recordText = ({ value, unit }: { value: number; unit: MarkUnit }) =>
  `${formatMark(value, unit).replace(".", ",")} ${text.recordUnit[unit]}`;

type MatchdayJokersProps = {
  /** The head-to-head of the matchday; null on a bonus one. */
  duel: { home: boolean } | null;
  locked: boolean;
  hand: ManagerJokerHand;
  mine: MatchdayJoker | null;
  /** The opponent's joker, once locked: its name and the athlete it aims at. */
  opponent: { kind: ManagerJoker; athleteName: string | null } | null;
  /** The starters of the match sheet now. */
  starters: JokerAthlete[];
  /** The starters' personal bests, for « Record perso »; a starter not listed has none known. */
  records?: StarterRecordView[];
  /** The athletes of the team neither starter nor substitute. */
  offSheet: JokerAthlete[];
  opponentTeam: { athleteId: string; name: string }[];
  /** The name of any athlete of the team or of the opponent's. */
  names: Record<string, string>;
  play: (kind: ManagerJoker | null, athleteId: string | null) => JokerAnswer;
  coach: (outId: string, inId: string) => JokerAnswer;
  /** The opponent's lineup of now, once « Scout » is down (#1249). */
  scouted?: ScoutReport | null;
  /** The team page, where « Transfert express » is played (#1249). */
  teamHref?: string;
};

/** The animal of the band that stands for each Manager family (the drawings of « Ma bande »). */
const FAMILY_ANIMAL: Record<ManagerFamily, AnimalName> = {
  sprint: "guepard",
  distance: "lievre",
  jumps: "kangourou",
  throws: "ours",
};

/** The drawing of a family, small, next to a name that says it (decorative). */
export function FamilyMark({ family }: { family: ManagerFamily | null }) {
  return family ? <Animal kind={FAMILY_ANIMAL[family]} className="size-6" /> : null;
}

/** The drawing of each joker (boards/1480 « MJoker »): one object per card. */
const JOKER_DRAWING: Record<ManagerJoker, JokerArtKind> = {
  captain: "armband",
  false_start: "false_start",
  extended_bench: "bench",
  coaching: "board",
  home_advantage: "stand",
  personal_best: "stopwatch",
  scout: "binoculars",
  express_transfer: "jersey",
};

/** « Joker 3/8 »: the place of a joker among the eight. */
const jokerNumber = (kind: ManagerJoker) => MANAGER_JOKERS.indexOf(kind) + 1;

/** An athlete to choose as the target of a joker: a chip of at least 44 px. */
type Chip = { id: string; label: string; family?: ManagerFamily | null; disabled?: boolean };

function Chips({
  label,
  chips,
  selected,
  onPick,
  disabled,
}: {
  label: string;
  chips: Chip[];
  selected: string | null;
  onPick: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {chips.map((chip) => {
        const on = chip.id === selected;
        return (
          <button
            key={chip.id}
            type="button"
            aria-pressed={on}
            disabled={disabled || chip.disabled}
            onClick={() => onPick(chip.id)}
            className={cn(
              "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border-2 px-3 text-left text-sm font-semibold break-words disabled:opacity-50",
              on
                ? "border-gold-ink bg-gold-ink text-gold-soft"
                : "border-gold-ink/40 bg-background text-foreground",
            )}
          >
            {chip.family && <FamilyMark family={chip.family} />}
            <span className="min-w-0">{chip.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One card of the hand. */
type HandCard = {
  id: ManagerJoker;
  name: string;
  /** Played on another matchday. */
  played: boolean;
  /** Not playable here (away from home, played from the team page): the label it shows. */
  off?: string;
  /** New in the game, never played: a red « NEW » tag on its corner (#1247). */
  isNew: boolean;
};

/**
 * The hand of the matchday on the game direction (#1481): the cards of the season in four
 * columns, touch a free card to put it down (lifted, gold ring), touch it again to take it back.
 * A card played is hatched. While a choice is sent every card waits; a refusal shows under it.
 */
function ManagerHand({
  cards,
  placed,
  onPlace,
  pending = false,
  frozen = false,
  error,
  explain,
  children,
}: {
  cards: HandCard[];
  placed: string | null;
  onPlace: (id: string | null) => void;
  pending?: boolean;
  /** Nothing changes any more: the scout is down. */
  frozen?: boolean;
  error?: ErrorCode | null;
  explain?: ReactNode;
  children?: ReactNode;
}) {
  const hand = messages.managerJokers;
  const inHand = cards.filter((c) => !c.played && !c.off && c.id !== placed).length;
  const down = cards.find((c) => c.id === placed);
  return (
    <div className="flex flex-col gap-2" aria-busy={pending || undefined}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-bold">{messages.jokerHand.title}</span>
        <span className="text-muted-foreground">{hand.handCount(inHand)}</span>
      </div>
      <ul className="grid grid-cols-[repeat(4,minmax(0,1fr))] gap-1.5 pt-2">
        {cards.map((card) => {
          const isDown = card.id === placed;
          return (
            <li key={card.id} className="relative flex">
              {card.isNew && !card.played && !card.off && !isDown && (
                <span className="pointer-events-none absolute -top-1.5 -right-1 z-10 rounded-full bg-[var(--countdown-very-soon)] px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-[var(--countdown-very-soon-foreground)] shadow">
                  {messages.jokerHand.isNew}
                </span>
              )}
              <JokerCard
                className="w-full"
                name={card.name}
                number={jokerNumber(card.id)}
                total={MANAGER_JOKERS.length}
                art={JOKER_DRAWING[card.id]}
                selected={isDown}
                played={card.played}
                off={card.off ?? null}
                pending={pending || (frozen && !card.played && !card.off)}
                onSelect={() => onPlace(isDown ? null : card.id)}
              />
            </li>
          );
        })}
      </ul>
      {down ? (
        <div className="flex flex-col gap-1 rounded-2xl bg-gold-soft p-3 text-gold-ink">
          <p className="font-extrabold break-words">{hand.placed(down.name)}</p>
          {explain && <p className="text-sm">{explain}</p>}
          {children}
        </div>
      ) : (
        !frozen && <p className="text-sm text-muted-foreground">{hand.handHint}</p>
      )}
      {pending && (
        <p role="status" className="text-sm text-muted-foreground">
          {hand.sending}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[error]}
        </p>
      )}
    </div>
  );
}

/**
 * « Ta carte de la journée » on the lineup of a head-to-head (#1091, #1121): a hand of the season's
 * jokers, one put down with its target until the lock; after it, both cards face up, and
 * « Coaching » to use.
 */
export function MatchdayJokers(props: MatchdayJokersProps) {
  const { duel, locked } = props;
  return (
    <section aria-labelledby="matchday-joker" className="flex flex-col gap-3">
      <div>
        <h2 id="matchday-joker" className="font-game text-xl font-black uppercase">
          {text.title}
        </h2>
        {duel && <p className="text-sm text-muted-foreground">{text.hint}</p>}
      </div>
      {!duel ? (
        <p className="rounded-card bg-muted p-4 text-sm font-semibold">{text.bonusDay}</p>
      ) : locked ? (
        <Revealed {...props} />
      ) : (
        <MatchdayHand {...props} home={duel.home} />
      )}
    </section>
  );
}

function MatchdayHand(props: MatchdayJokersProps & { home: boolean }) {
  const { hand, mine, play, home } = props;
  const [placed, setPlaced] = useState<ManagerJoker | null>(mine?.kind ?? null);
  const [target, setTarget] = useState<string | null>(mine?.athleteId ?? null);
  // What the server has: « kind:athlete ».
  const [saved, setSaved] = useState(mine ? `${mine.kind}:${mine.athleteId}` : null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  const send = (kind: ManagerJoker | null, athleteId: string | null) => {
    setError(null);
    startTransition(async () => {
      const result = await play(kind, athleteId);
      if (result.error) setError(result.error);
      else {
        setPlaced(kind);
        setTarget(athleteId);
        setSaved(kind && `${kind}:${athleteId}`);
      }
    });
  };
  const onPlace = (id: string | null) => {
    setError(null);
    if (!isManagerJoker(id)) {
      // Taking back a card the server has: it leaves the matchday; otherwise it was only chosen.
      if (saved) send(null, null);
      else {
        setPlaced(null);
        setTarget(null);
      }
      return;
    }
    // A card with a target waits for its athlete before it is sent; « Scout », which stays once
    // down, waits for its confirmation.
    if (hasTarget(id) || id === "scout") {
      setPlaced(id);
      setTarget(null);
    } else send(id, null);
  };

  const kinds = new Set([
    ...hand.remaining,
    ...hand.used.map((u) => u.kind),
    ...(hand.onMatchday ? [hand.onMatchday] : []),
  ]);
  const spent = new Set(hand.used.map((u) => u.kind).filter((k) => k !== hand.onMatchday));
  const cards: HandCard[] = MANAGER_JOKERS.filter((k) => kinds.has(k)).map((k) => ({
    id: k,
    name: text.name[k],
    off: spent.has(k)
      ? undefined
      : k === "home_advantage" && !home
        ? text.away
        : k === "express_transfer"
          ? text.transferElsewhere
          : undefined,
    played: spent.has(k),
    isNew: NEW_MANAGER_JOKERS.includes(k) && !spent.has(k),
  }));
  // « Scout » sent stays on the matchday: the hand no longer changes.
  const scouting = saved === "scout:null";
  const transferInHand = hand.remaining.includes("express_transfer");

  const chips: Chip[] =
    placed === "captain"
      ? props.starters.map((a) => ({ id: a.athleteId, label: a.name, family: a.family }))
      : placed === "false_start"
        ? props.opponentTeam.map((a) => ({ id: a.athleteId, label: a.name }))
        : placed === "extended_bench"
          ? props.offSheet.map((a) => ({ id: a.athleteId, label: a.name, family: a.family }))
          : placed === "personal_best"
            ? props.starters.map((a) => {
                const record = props.records?.find((r) => r.athleteId === a.athleteId)?.record;
                return {
                  id: a.athleteId,
                  label: text.recordChip(a.name, record ? recordText(record) : null),
                  // No record known: the starter is greyed, the card cannot aim at them.
                  disabled: !record,
                };
              })
            : [];

  return (
    <div className="flex flex-col gap-3">
      <ManagerHand
        cards={cards}
        placed={placed}
        onPlace={onPlace}
        pending={pending}
        frozen={scouting}
        error={error}
        explain={placed && text.explain[placed]}
      >
        {hasTarget(placed) && (
          <div className="flex flex-col gap-2 pt-1">
            <p className="text-sm font-bold">
              {placed === "false_start"
                ? text.target.false_start(text.opponentName)
                : text.target[placed]}
            </p>
            {chips.length === 0 ? (
              <p className="text-sm">{text.noTarget}</p>
            ) : (
              <Chips
                label={
                  placed === "false_start"
                    ? text.target.false_start(text.opponentName)
                    : text.target[placed]
                }
                chips={chips}
                selected={target}
                disabled={pending}
                onPick={(id) => send(placed, id)}
              />
            )}
          </div>
        )}
        {placed === "personal_best" && chips.length > 0 && (
          <p className="text-sm">{text.recordKeep}</p>
        )}
        {placed === "coaching" && <p className="text-sm font-semibold">{text.coachingWaits}</p>}
        {placed === "scout" && !scouting && (
          <div className="flex flex-col gap-2 pt-1">
            <p className="text-sm font-semibold">{text.scoutWarn}</p>
            <button
              type="button"
              disabled={pending}
              onClick={() => send("scout", null)}
              className={buttonVariants({ className: "self-start" })}
            >
              {pending ? text.scoutSending : text.scoutSend}
            </button>
          </div>
        )}
        {placed === "scout" && scouting && props.scouted && <ScoutView report={props.scouted} />}
        {!pending && saved === `${placed}:${target}` && hasTarget(placed) && target && (
          <p role="status" className="text-sm font-semibold">
            {placed === "personal_best"
              ? text.recordDone(props.names[target] ?? "?")
              : text.targetDone(text.name[placed], props.names[target] ?? "?")}
          </p>
        )}
      </ManagerHand>
      {transferInHand && props.teamHref && (
        <Link
          href={props.teamHref}
          className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
        >
          {text.transferLink}
        </Link>
      )}
    </div>
  );
}

/**
 * What « Scout » shows (#1249): the opponent's starters of now, counted by family and named, and
 * whether a captain is down; the state of now, which can still change until the lock.
 */
export function ScoutView({ report }: { report: ScoutReport }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-background p-3 text-foreground">
      <p className="text-sm font-extrabold break-words">{text.scoutTitle(text.opponentName)}</p>
      {report.starters.length === 0 ? (
        <p className="text-sm">{text.scoutNoLineup}</p>
      ) : (
        <>
          <ul
            className="grid grid-cols-2 gap-1.5"
            aria-label={text.scoutCount(report.starters.length)}
          >
            {MANAGER_FAMILIES.map((family) => (
              <li
                key={family}
                className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-muted px-2.5 text-sm"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-semibold break-words">
                  <FamilyMark family={family} />
                  {text.familyName[family]}
                </span>
                <span className="font-game font-black tabular-nums">{report.byFamily[family]}</span>
              </li>
            ))}
          </ul>
          <ul className="flex flex-col gap-1 text-sm">
            {report.starters.map((s) => (
              <li key={s.athleteId} className="flex items-center gap-1.5 break-words">
                <FamilyMark family={s.family} />
                <span className="min-w-0">{s.name}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-sm font-semibold">{text.scoutCaptain(report.captain)}</p>
      <p className="text-xs text-muted-foreground">{text.scoutNow}</p>
    </div>
  );
}

/** One side of the reveal: the card played, with the athlete it aims at. */
function FaceUp({
  who,
  kind,
  athlete,
}: {
  who: string;
  kind: ManagerJoker | null;
  athlete: string | null;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
      <span className="text-xs font-bold">{who}</span>
      {kind ? (
        <JokerCard
          className="w-full max-w-28"
          name={text.name[kind]}
          number={jokerNumber(kind)}
          total={MANAGER_JOKERS.length}
          art={JOKER_DRAWING[kind]}
        />
      ) : (
        <span className="flex aspect-[2/3] w-full max-w-28 items-center justify-center rounded-[10px] border-2 border-dashed border-current/40 px-1 text-sm font-extrabold">
          {text.noCard}
        </span>
      )}
      {athlete && <span className="w-full text-xs break-words">{athlete}</span>}
    </div>
  );
}

function Revealed(props: MatchdayJokersProps) {
  const { mine, opponent, names } = props;
  const myTarget = mine && hasTarget(mine.kind) && mine.athleteId ? names[mine.athleteId] : null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-foreground p-3.5 text-background">
      <p className="font-bold">{text.revealed}</p>
      <div className="flex gap-2">
        <FaceUp who={text.you} kind={mine?.kind ?? null} athlete={myTarget ?? null} />
        <FaceUp
          who={text.them}
          kind={opponent?.kind ?? null}
          athlete={opponent?.athleteName ?? null}
        />
      </div>
      <p className="text-sm font-semibold">{text.revealTaunt(!!mine, !!opponent)}</p>
      {mine?.kind === "coaching" &&
        (mine.coached && mine.athleteId && mine.replacedId ? (
          <p className="text-sm font-semibold">
            {text.coachDone(names[mine.athleteId] ?? "?", names[mine.replacedId] ?? "?")}
          </p>
        ) : (
          <Coaching {...props} />
        ))}
    </div>
  );
}

/** « Coaching » after the lock, in two steps: who goes out, then who comes in (same family). */
function Coaching({ starters, offSheet, coach }: MatchdayJokersProps) {
  const [outId, setOutId] = useState<string | null>(null);
  const [inId, setInId] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const out = starters.find((s) => s.athleteId === outId);
  const candidates = out?.family ? offSheet.filter((a) => a.family === out.family) : [];
  const chip = (a: JokerAthlete): Chip => ({
    id: a.athleteId,
    label: a.name,
    family: a.family,
  });

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-gold-soft p-3 text-gold-ink">
      <p className="text-sm">{text.explain.coaching}</p>
      <p className="text-sm font-bold">{text.coachOut}</p>
      <Chips
        label={text.coachOut}
        chips={starters.map(chip)}
        selected={outId}
        disabled={pending}
        onPick={(id) => {
          setOutId(id);
          setInId(null);
          setError(null);
        }}
      />
      <p className="text-sm font-bold">{text.coachIn}</p>
      {!out ? (
        <p className="text-sm">{text.coachPickOut}</p>
      ) : candidates.length === 0 ? (
        <p className="text-sm">{text.coachNone}</p>
      ) : (
        <Chips
          label={text.coachIn}
          chips={candidates.map(chip)}
          selected={inId}
          disabled={pending}
          onPick={(id) => {
            setInId(id);
            setError(null);
          }}
        />
      )}
      <button
        type="button"
        disabled={pending || !outId || !inId}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            // Once done, the page shows the coaching used in place of these steps.
            const result = await coach(outId!, inId!);
            if (result.error) setError(result.error);
          });
        }}
        className={buttonVariants({ className: "self-start" })}
      >
        {pending ? text.coachSending : text.coachSend}
      </button>
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[error]}
        </p>
      )}
    </div>
  );
}

/**
 * What a joker changed, in points: the extended bench and the coaching say what their athlete
 * brought (already in the score), the others what they added or took; 0 is « sans effet ».
 */
function EffectPoints({ kind, points }: { kind: ManagerJoker; points: number }) {
  return (
    <span className="shrink-0 font-game text-sm font-black tabular-nums">
      {points === 0
        ? text.noEffect
        : kind === "extended_bench" || kind === "coaching"
          ? text.brought(points)
          : text.effectPoints(points)}
    </span>
  );
}

/** What the jokers of a head-to-head did to a score (#1091), with the athlete they aimed at. */
export function JokerEffects({
  effects,
}: {
  effects: readonly (ManagerJokerEffect & { name?: string | null })[];
}) {
  if (effects.length === 0) return null;
  return (
    <section aria-labelledby="joker-effects" className="flex flex-col gap-2">
      <h2 id="joker-effects" className={heading}>
        {text.effectsTitle}
      </h2>
      <ul aria-labelledby="joker-effects" className="flex flex-col gap-1.5">
        {effects.map((e) => {
          return (
            <li
              key={`${e.by}-${e.kind}`}
              className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-gold-soft px-3.5 py-2 text-gold-ink"
            >
              <span className="min-w-0 break-words text-sm font-semibold">
                {text.effect(text.name[e.kind], e.by, e.name ?? null)}
              </span>
              <EffectPoints kind={e.kind} points={e.points} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A side of a head-to-head and the joker it played, seen from the lock (#1091). */
export type DuelJokerSide = {
  pseudo: string;
  joker: { kind: ManagerJoker; athleteName: string | null; points: number | null } | null;
};

/** The jokers of both sides of a head-to-head, with what they changed once scored. */
export function DuelJokers({ sides }: { sides: DuelJokerSide[] }) {
  const played = sides.filter((s) => s.joker !== null);
  if (played.length === 0) return null;
  return (
    <section aria-labelledby="duel-jokers" className="flex flex-col gap-2">
      <h2 id="duel-jokers" className={heading}>
        {text.effectsTitle}
      </h2>
      <ul aria-labelledby="duel-jokers" className="flex flex-col gap-1.5">
        {played.map(({ pseudo, joker }) => {
          const { kind, athleteName, points } = joker!;
          return (
            <li
              key={pseudo}
              className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-gold-soft px-3.5 py-2 text-gold-ink"
            >
              <span className="min-w-0 break-words text-sm font-semibold">
                {text.duelLine(pseudo, text.name[kind], athleteName)}
              </span>
              {points !== null && <EffectPoints kind={kind} points={points} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
