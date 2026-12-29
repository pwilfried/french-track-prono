"use client";

import { useId, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import type { LeagueKind, PredictionLeague } from "@/application/prediction-leagues";
import { Lock, Medal } from "@/components/game/icons";
import { jokerArt } from "@/components/game/joker-drawings";
import { JokerHand, type HandCard } from "@/components/jokers/joker-hand";
import { buttonVariants } from "@/components/ui/button";
import { ChipStatus } from "@/components/ui/chip-status";
import { formatMark, type DisciplineFamily, type MarkUnit } from "@/domain/discipline";
import {
  isPredictionJoker,
  NEW_JOKERS,
  PREDICTION_JOKERS,
  type JokerHand as JokerHandState,
  type PredictionJoker,
} from "@/domain/league-jokers";
import { DEFAULT_JOKER_VALUES, type JokerValues } from "@/domain/joker-values";
import {
  MARK_MAX_LENGTH,
  markExample,
  markInputMode,
  readMark,
  type MarkRange,
} from "@/domain/mark-range";
import { cn } from "@/lib/utils";
import { sendSafely } from "@/lib/safe-action";

import { BottomSheet } from "../ui/bottom-sheet";
import { SpyTrendCard, type SpyTrend } from "./league-jokers";

const text = messages.predictionLeagues;

/** Sets the leagues the prediction counts in; the error code when it is refused. */
export type SavePredictionLeagues = (leagueIds: string[]) => Promise<{ error?: ErrorCode }>;

/** The id of the block on the page of the event: the sheet leads there once done. */
const PREDICTION_LEAGUES_ID = "ce-prono-compte";

const kindLabel: Record<LeagueKind, string> = {
  private: messages.leagues.privateBadge,
  public: messages.leagues.publicBadge,
  official: messages.leagues.officialBadge,
};

function KindChip({ kind }: { kind: LeagueKind }) {
  return (
    <ChipStatus tone={kind === "official" ? "brand" : "neutral"}>{kindLabel[kind]}</ChipStatus>
  );
}

/** « Classement général · Toujours »: the podium always counts there, without a choice. */
function GeneralLine() {
  return (
    <li className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-2">
      <span className="min-w-0 font-bold break-words">{text.general}</span>
      <ChipStatus tone="gold">{text.always}</ChipStatus>
    </li>
  );
}

function LeagueText({ league }: { league: PredictionLeague }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-bold break-words">{league.name}</span>
      <span className="block text-sm text-muted-foreground">
        {text.standing(league.memberCount, league.rank)}
      </span>
    </span>
  );
}

/**
 * Brings the player to « Sors tes jokers »: scrolls to the block and highlights it for a moment,
 * so the cards are in view without another tap (#1147).
 */
export function revealJokers() {
  requestAnimationFrame(() => {
    const block = document.getElementById(PREDICTION_LEAGUES_ID);
    if (!block) return;
    block.scrollIntoView({ block: "start" });
    block.classList.add("ring-4", "ring-ring");
    window.setTimeout(() => block.classList.remove("ring-4", "ring-ring"), 2500);
  });
}

/**
 * « Ajouter ce prono à mes ligues » (#1068, #1147): after a save, the player's leagues counting the
 * competition, none checked. Coming from a league (`origin`), the prediction counts there already:
 * the sheet only offers the other ones. A single league to offer is a plain question, without a
 * list. « Plus tard » closes it: the podium counts in the general ranking whatever the choice.
 * After the add the sheet closes on the jokers (`onDone`).
 */
export function PredictionLeaguesSheet({
  open,
  onClose,
  onDone,
  leagues,
  origin,
  lockLabel,
  save,
}: {
  open: boolean;
  onClose: () => void;
  /** The prediction was added: lead to the jokers. */
  onDone: () => void;
  leagues: PredictionLeague[];
  /** The league the player comes from: already counted, never asked. */
  origin?: string;
  /** « samedi 23 novembre à 19:00 », Paris time. */
  lockLabel: string;
  save: SavePredictionLeagues;
}) {
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  const toggle = (id: string) =>
    setChecked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const counted = leagues.filter((l) => l.counted).map((l) => l.id);
  const originLeague = leagues.find((l) => l.id === origin);
  const offered = leagues.filter((l) => l.id !== origin && !l.counted);
  const single = offered.length === 1 ? offered[0] : undefined;
  const chosen = single ? [single.id] : checked;
  const submit = () =>
    startTransition(async () => {
      setError(null);
      const ids = [...new Set([...counted, ...(origin ? [origin] : []), ...chosen])];
      const result = await sendSafely(() => save(ids));
      if (result.error) setError(result.error);
      else onDone();
    });
  const lead = originLeague
    ? text.sheetTextOrigin(originLeague.name)
    : single
      ? text.sheetTextOne(single.name)
      : text.sheetText;

  return (
    <BottomSheet open={open} onClose={onClose} title={text.sheetTitle}>
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed">{lead}</p>
        {!single && (
          <ul className="flex flex-col gap-2">
            <GeneralLine />
            {offered.map((league) => {
              const on = checked.includes(league.id);
              return (
                <li key={league.id}>
                  <label
                    className={cn(
                      "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 px-3.5 py-2",
                      on ? "border-accent-text bg-primary-soft" : "border-border bg-card",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(league.id)}
                      className="size-6 shrink-0 accent-primary"
                    />
                    <LeagueText league={league} />
                    <KindChip kind={league.kind} />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">{text.sheetNote(lockLabel)}</p>
        {error && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[error]}
          </p>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={chosen.length === 0 || pending}
          className={cn(buttonVariants(), "w-full")}
        >
          {pending
            ? text.adding
            : single
              ? text.addTo(single.name)
              : chosen.length === 0
                ? text.pickOne
                : text.add(chosen.length)}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className={cn(buttonVariants({ variant: "outline" }), "w-full")}
        >
          {text.later}
        </button>
      </div>
    </BottomSheet>
  );
}

/** My jokers in a league, seen from the open event (#1090), with the trend of a spy played there. */
export type LeagueJokersView = {
  hand: JokerHandState;
  /** Shown once the spy is played on the event. */
  spy?: SpyTrend | null;
};

/**
 * Plays a joker (null: takes it back) in a league, a sabotage with its `target`, a chrono with the
 * winner's `mark` (#1248); the error code when it is refused.
 */
export type PlayLeagueJoker = (
  leagueId: string,
  joker: PredictionJoker | null,
  target?: string,
  mark?: number,
) => Promise<{ error?: ErrorCode }>;

/** What « Chrono » and « Cocorico » need to know of the event (#1248), the same in every league. */
export type JokerEvent = {
  /** The discipline, how it measures a mark, its margin (#1320); absent: the chrono is greyed. */
  chrono?: {
    discipline: string;
    unit: MarkUnit;
    family: DisciplineFamily;
    margin: number;
    /** The plausible marks (#2379). */
    range: MarkRange;
  } | null;
  /**
   * Why the cocorico is greyed (null: playable), the French athletes of my podium, and whether
   * the event is a women's one (the banner agrees with it).
   */
  cocorico?: { off: "national" | "none" | null; french: string[]; feminine: boolean };
  /** The joker values of the competition (#1311); absent: the first ones. */
  values?: JokerValues;
};

const isNewJoker = (j: PredictionJoker) => NEW_JOKERS.includes(j);
const jokerText = messages.leagueJokers;

/** A mark as the banner of « Chrono » writes it: 9.85 s, 8.12 m, 8125 pts, 3:35.20. */
function chronoMarkText(value: number, unit: MarkUnit): string {
  const mark = formatMark(value, unit);
  return mark.includes(":") ? mark : `${mark} ${jokerText.chronoUnit[unit]}`;
}

/**
 * Under the player's podium (#1068, #1121). Open: « Sors tes jokers », one card per league with
 * its switch and, once on, its hand of jokers; a league switched off shows no card. Locked:
 * « Compte » or « Ne compte pas » per league. The general ranking always counts the podium.
 */
export function PredictionLeaguesBlock({
  leagues,
  locked,
  lockLabel,
  save,
  jokers = {},
  play,
  jokerEvent = {},
}: {
  leagues: PredictionLeague[];
  locked: boolean;
  lockLabel: string;
  save?: SavePredictionLeagues;
  /** My jokers in each league that has some, by league id (open event only). */
  jokers?: Record<string, LeagueJokersView>;
  play?: PlayLeagueJoker;
  jokerEvent?: JokerEvent;
}) {
  const [counted, setCounted] = useState(() => leagues.filter((l) => l.counted).map((l) => l.id));
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  // A save elsewhere (the sheet) brings new leagues from the server: follow them.
  const fromServer = leagues
    .filter((l) => l.counted)
    .map((l) => l.id)
    .join(",");
  const [seen, setSeen] = useState(fromServer);
  if (seen !== fromServer) {
    setSeen(fromServer);
    setCounted(fromServer ? fromServer.split(",") : []);
  }
  const toggle = (id: string, on: boolean) => {
    if (!save) return;
    const before = counted;
    const next = on ? [...before, id] : before.filter((x) => x !== id);
    setCounted(next);
    startTransition(async () => {
      setError(null);
      const result = await sendSafely(() => save(next));
      if (result.error) {
        setCounted(before);
        setError(result.error);
      }
    });
  };

  return (
    <section
      id={PREDICTION_LEAGUES_ID}
      aria-labelledby="prediction-leagues-title"
      aria-busy={pending || undefined}
      className="mx-4 flex scroll-mt-4 flex-col gap-3"
    >
      <div className="flex flex-col gap-2">
        <h2
          id="prediction-leagues-title"
          className="font-game text-[28px] leading-none font-black uppercase"
        >
          {locked ? text.blockTitle : text.jokersTitle}
        </h2>
        <p className="text-sm leading-snug text-game-ink-soft">
          {locked ? text.lockedText(counted.length) : text.jokersText}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {locked ? (
          <GeneralLine />
        ) : (
          <li className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-game-card px-3.5 py-2 ring-1 ring-game-edge">
            <span className="min-w-0 font-extrabold break-words">{text.general}</span>
            <span className="shrink-0 rounded-full bg-game-inset px-2.5 py-0.5 text-xs font-bold text-game-ink-soft">
              {text.noJoker}
            </span>
          </li>
        )}
        {leagues.map((league) => {
          const on = counted.includes(league.id);
          return locked ? (
            <li key={league.id}>
              <div className="flex min-h-14 items-center gap-3 rounded-2xl bg-game-card px-3.5 py-2 ring-1 ring-game-edge">
                <LeagueText league={league} />
                <ChipStatus tone={on ? "ok" : "ghost"}>
                  {on ? text.counts : text.notCounted}
                </ChipStatus>
              </div>
            </li>
          ) : (
            <LeagueCard
              key={league.id}
              league={league}
              on={on}
              switching={pending}
              toggle={(next) => toggle(league.id, next)}
              jokers={jokers[league.id]}
              play={play}
              jokerEvent={jokerEvent}
            />
          );
        })}
      </ul>
      {pending && (
        <p role="status" className="text-sm text-game-ink-soft">
          {text.saving}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[error]}
        </p>
      )}
      <p className="text-sm text-game-ink-soft">
        {locked ? (
          <>
            <Lock aria-hidden className="mr-1 inline align-[-0.125em]" />
            {text.lockedFoot}
          </>
        ) : (
          text.openFoot(lockLabel)
        )}
      </p>
    </section>
  );
}

const boxButton = buttonVariants();

/** A league of the open event: its switch and, once on, its hand of jokers (#1121). */
function LeagueCard({
  league,
  on,
  switching,
  toggle,
  jokers: view,
  play,
  jokerEvent = {},
}: {
  league: PredictionLeague;
  on: boolean;
  switching: boolean;
  toggle: (on: boolean) => void;
  jokers?: LeagueJokersView;
  play?: PlayLeagueJoker;
  jokerEvent?: JokerEvent;
}) {
  const hand = view?.hand;
  const fromServer = hand?.onEvent ?? null;
  const targetFromServer = hand?.onEventTarget ?? null;
  const markFromServer = hand?.onEventMark ?? null;
  const [placed, setPlaced] = useState<PredictionJoker | null>(fromServer);
  const [target, setTarget] = useState<string | null>(targetFromServer);
  const [mark, setMark] = useState<number | null>(markFromServer);
  const serverKey = `${fromServer}:${targetFromServer}:${markFromServer}`;
  const [seen, setSeen] = useState(serverKey);
  if (seen !== serverKey) {
    setSeen(serverKey);
    setPlaced(fromServer);
    setTarget(targetFromServer);
    setMark(markFromServer);
  }
  const [ask, setAsk] = useState<"off" | "spy" | "sabotage" | "chrono" | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  const send = (
    joker: PredictionJoker | null,
    then?: () => void,
    aimed?: string,
    timed?: number,
  ) => {
    if (!play) return;
    setError(null);
    setAsk(null);
    startTransition(async () => {
      const result = await sendSafely(() =>
        timed !== undefined
          ? play(league.id, joker, undefined, timed)
          : aimed
            ? play(league.id, joker, aimed)
            : play(league.id, joker),
      );
      if (result.error) setError(result.error);
      else {
        setPlaced(joker);
        setTarget(aimed ?? null);
        setMark(timed ?? null);
        then?.();
      }
    });
  };
  const onSwitch = (next: boolean) => {
    setError(null);
    setAsk(null);
    // The spy never comes back: switching off keeps it, without a question.
    if (!next && placed && placed !== "spy") setAsk("off");
    else toggle(next);
  };
  const onPlace = (id: string | null) => {
    if (!isPredictionJoker(id)) return send(null);
    if (id === "spy" || id === "sabotage" || id === "chrono") {
      setError(null);
      setAsk(id);
    } else send(id);
  };

  const rivals = league.rivals ?? [];
  const pseudoOf = (userId: string | null) => rivals.find((r) => r.userId === userId)?.pseudo;
  const leader = rivals[0]?.pseudo;
  const mirrorOff = league.mirrorAllowed === false && placed !== "mirror";
  const chrono = jokerEvent.chrono ?? null;
  const chronoOff = !chrono && placed !== "chrono";
  const cocoricoOff = (placed !== "cocorico" && jokerEvent.cocorico?.off) || null;
  const margin = chrono && jokerText.chronoMargin(chrono.margin, chrono.unit);
  const values = jokerEvent.values ?? DEFAULT_JOKER_VALUES;
  const rules = jokerText.explain(values);
  const explain = (joker: PredictionJoker) => {
    if (joker === "chrono") {
      return chrono && margin && mark !== null
        ? jokerText.chronoPlaced(chronoMarkText(mark, chrono.unit), margin, values.chrono)
        : rules.chrono;
    }
    if (joker === "cocorico") {
      const french = jokerEvent.cocorico;
      return french
        ? jokerText.cocoricoPlaced(french.french, french.feminine, values.cocorico)
        : rules.cocorico;
    }
    if (joker === "spy") return jokerText.spySpent;
    if (joker === "sabotage") {
      const aimed = pseudoOf(target);
      return aimed ? jokerText.sabotagePlaced(aimed, values.sabotage) : rules.sabotage;
    }
    if (joker === "mirror")
      return leader
        ? jokerText.mirrorPlaced(leader, values.mirror)
        : jokerText.mirrorPlacedNoLeader(values.mirror);
    return rules[joker];
  };

  const spent = new Set(hand?.used.map((u) => u.joker).filter((j) => j !== hand.onEvent));
  const cards: HandCard[] = hand
    ? PREDICTION_JOKERS.filter(
        (j) => hand.remaining.includes(j) || spent.has(j) || j === hand.onEvent,
      ).map((j) => ({
        id: j,
        name: jokerText.name[j],
        art: jokerArt(j),
        off: spent.has(j)
          ? { label: messages.jokerHand.played }
          : j === "mirror" && mirrorOff
            ? { label: jokerText.mirrorTop }
            : j === "chrono" && chronoOff
              ? { label: jokerText.chronoOff }
              : j === "cocorico" && cocoricoOff
                ? { label: jokerText.cocoricoOff[cocoricoOff] }
                : undefined,
        isNew: isNewJoker(j) && !spent.has(j),
      }))
    : [];

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-[18px] bg-game-card p-3.5",
        on ? "ring-2 ring-game-gold-stroke" : "ring-1 ring-game-edge",
      )}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block font-game text-xl leading-none font-black break-words uppercase">
            {league.name}
          </span>
          <span className="mt-1 block text-xs text-game-ink-soft">
            {text.rankLine(league.memberCount, league.rank)}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={text.switchLabel(league.name)}
          checked={on}
          disabled={switching || pending}
          onChange={(e) => onSwitch(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={cn(
            "relative h-8 w-[52px] shrink-0 rounded-full transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-game-gold peer-disabled:opacity-50 motion-reduce:transition-none",
            on ? "bg-game-win" : "bg-game-edge-strong",
          )}
        >
          <span
            className={cn(
              "absolute top-[3px] left-[3px] size-[26px] rounded-full bg-white transition-transform motion-reduce:transition-none",
              on && "translate-x-5",
            )}
          />
        </span>
      </label>
      {ask === "off" && placed ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-gold-soft p-3 text-gold-ink">
          <p className="text-sm font-semibold">{text.offConfirm(jokerText.name[placed])}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => send(null, () => toggle(false))}
              className={boxButton}
            >
              {pending ? messages.jokerHand.sending : text.takeBack}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setAsk(null)}
              className={buttonVariants({ variant: "outline" })}
            >
              {text.keep}
            </button>
          </div>
        </div>
      ) : on ? (
        hand && (
          <JokerHand
            cards={cards}
            placed={placed}
            onPlace={onPlace}
            pending={pending}
            frozen={!hand.canChange || placed === "spy" || !play}
            error={error}
            explain={placed && explain(placed)}
          />
        )
      ) : (
        hand && <p className="text-sm font-semibold text-game-ink-soft">{text.off}</p>
      )}
      {ask === "spy" && on && (
        <div className="flex flex-col gap-2 rounded-2xl bg-foreground p-3 text-background">
          <p className="text-sm font-semibold">{jokerText.spyAsk}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => send("spy")} className={boxButton}>
              {jokerText.spyGo}
            </button>
            <button
              type="button"
              onClick={() => setAsk(null)}
              className="inline-flex min-h-11 items-center rounded-full border-2 border-background px-4 text-sm font-bold"
            >
              {jokerText.spyLater}
            </button>
          </div>
        </div>
      )}
      {ask === "sabotage" && on && (
        <div className="flex flex-col gap-2 rounded-2xl bg-nuit p-3 text-white dark:ring-1 dark:ring-white/25">
          <p className="text-sm font-semibold">{jokerText.sabotageAsk(values.sabotage)}</p>
          <ul className="flex flex-wrap gap-2">
            {rivals.map((r) => (
              <li key={r.userId}>
                <button
                  type="button"
                  aria-label={jokerText.sabotageTarget(r.pseudo)}
                  onClick={() => send("sabotage", undefined, r.userId)}
                  className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full bg-white px-4 text-sm font-bold break-all text-nuit"
                >
                  {r.rank <= 3 && <Medal aria-hidden />}
                  {r.pseudo}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setAsk(null)}
            className="inline-flex min-h-11 items-center self-start rounded-full border-2 border-white px-4 text-sm font-bold"
          >
            {jokerText.sabotageDrop}
          </button>
        </div>
      )}
      {ask === "chrono" && on && chrono && margin && (
        <ChronoAsk
          {...chrono}
          margin={margin}
          pending={pending}
          onPut={(value) => send("chrono", undefined, undefined, value)}
          onDrop={() => setAsk(null)}
        />
      )}
      {on && hand && mirrorOff && hand.remaining.includes("mirror") && (
        <p className="text-sm text-game-ink-soft">{jokerText.mirrorTopHelp}</p>
      )}
      {on && hand && cocoricoOff && hand.remaining.includes("cocorico") && (
        <p className="text-sm text-game-ink-soft">{jokerText.cocoricoOffHelp[cocoricoOff]}</p>
      )}
      {view?.spy && <SpyTrendCard league={league.name} trend={view.spy} />}
    </li>
  );
}

/**
 * « Chrono » (#1248): the panel under the hand asks for the winner's mark, read like a predicted
 * mark (the keyboard of the discipline, the comma accepted, a 1500 m in minutes), and puts the card
 * down once the mark is plausible for the discipline.
 */
function ChronoAsk({
  discipline,
  unit,
  family,
  range,
  margin,
  pending,
  onPut,
  onDrop,
}: {
  discipline: string;
  unit: MarkUnit;
  family: DisciplineFamily;
  range: MarkRange;
  margin: string;
  pending: boolean;
  onPut: (mark: number) => void;
  onDrop: () => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const put = () => {
    const value = readMark(typed, unit, range);
    if (typeof value !== "number") return setWrong(true);
    setWrong(false);
    onPut(value);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        put();
      }}
      className="flex flex-col gap-2 rounded-2xl bg-nuit p-3 text-white dark:ring-1 dark:ring-white/25"
    >
      <label htmlFor={id} className="text-sm font-semibold">
        {jokerText.chronoAsk(margin)}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode={markInputMode(unit, family)}
          placeholder={markExample(unit, range, family, discipline)}
          autoComplete="off"
          maxLength={MARK_MAX_LENGTH}
          aria-label={jokerText.chronoLabel}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `${id}-error` : undefined}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="min-h-11 w-28 min-w-0 rounded-xl bg-white px-3 font-mono text-base text-nuit tabular-nums"
        />
        <span className="font-bold">{jokerText.chronoUnit[unit]}</span>
        <button
          type="submit"
          disabled={pending || typed.trim() === ""}
          className="ml-auto inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-bold text-nuit disabled:opacity-60"
        >
          {pending ? messages.jokerHand.sending : jokerText.chronoGo}
        </button>
      </div>
      {wrong && (
        <p id={`${id}-error`} role="alert" className="text-sm font-semibold">
          {messages.errors.JOKER_BAD_MARK}
        </p>
      )}
      <button
        type="button"
        onClick={onDrop}
        className="inline-flex min-h-11 items-center self-start rounded-full border-2 border-white px-4 text-sm font-bold"
      >
        {jokerText.sabotageDrop}
      </button>
    </form>
  );
}
