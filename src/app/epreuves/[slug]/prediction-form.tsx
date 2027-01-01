"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal, useFormStatus } from "react-dom";

import { isListRefusal } from "@/application/errors";
import type { PredictionLeague } from "@/application/prediction-leagues";
import {
  PredictionLeaguesBlock,
  PredictionLeaguesSheet,
  revealJokers,
  type JokerEvent,
  type LeagueJokersView,
  type PlayLeagueJoker,
  type SavePredictionLeagues,
} from "@/components/leagues/prediction-leagues";
import { Check } from "@/components/game/icons";
import type { ChainNext } from "@/components/my-predictions/href";
import { takePodiumSheet } from "@/components/shell/install-offer";
import { PodiumInstallSheet } from "@/components/shell/install-prompt";
import { PodiumPicker, type PickerAthlete } from "@/components/podium/podium-picker";
import { paidRules, ScaleRules } from "@/components/rules/scale-rules";
import { parseMark, type DisciplineFamily, type MarkUnit } from "@/domain/discipline";
import {
  MARK_MAX_LENGTH,
  markFormat,
  markExample,
  markInputMode,
  readMark,
  type MarkRange,
} from "@/domain/mark-range";
import type { PredictionJoker } from "@/domain/league-jokers";
import { leagueOffer } from "@/domain/prediction-league-offer";
import {
  isComplete,
  keepListed,
  OTHER_ATHLETE,
  samePrediction,
  type PodiumDraft,
  type TypedPrediction,
  unlisted,
} from "@/domain/podium-draft";
import type { EventGender } from "@/domain/event";
import type { PodiumGap } from "@/domain/podium-gap";
import { athleteHref } from "@/domain/redirect";
import { cn } from "@/lib/utils";
import { sendSafely } from "@/lib/safe-action";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { messages } from "../../messages.fr";
import { FirstPredictionTips } from "./first-prediction-tips";
import { savePredictionAction, type MarkTexts, type PredictionState } from "./actions";
import { forgetPodium, keepPodium, readKeptPodium } from "./kept-podium";

/** The player's leagues counting the competition, where the podium may count too (#1068). */
export type FormLeagues = {
  list: PredictionLeague[];
  /** « samedi 23 novembre à 19:00 », Paris time. */
  lockLabel: string;
  save: SavePredictionLeagues;
  /** My jokers of the event in each league that has some (#1090), by league id. */
  jokers: Record<string, LeagueJokersView>;
  play: PlayLeagueJoker;
  /** What « Chrono » and « Cocorico » need to know of the event (#1248). */
  jokerEvent?: JokerEvent;
  /** The league in `?ligue` (#1147), as asked: ignored unless it is one of `list`. */
  requested?: string;
};

/** The podium of a signed-in player on an open event: compose, save. */
export function PredictionForm({
  eventId,
  slug,
  athletes,
  initial,
  markUnit,
  markFamily,
  markRange,
  discipline,
  tolerance,
  scale,
  jokersInPlay,
  leagues,
  chainNext,
  gaps,
  gender = "X",
}: {
  eventId: string;
  slug: string;
  athletes: PickerAthlete[];
  initial: PredictionState;
  /** Known for the discipline: the player may then predict a mark per athlete. */
  markUnit?: MarkUnit;
  markFamily?: DisciplineFamily;
  /** The plausible marks of the discipline (#2379), known with the unit. */
  markRange?: MarkRange;
  discipline: string;
  tolerance?: number;
  /** The scale shown in the rules sheet of « Règles » (#703). */
  scale: Record<string, number>;
  /** The league jokers the same sheet explains. */
  jokersInPlay: readonly PredictionJoker[];
  /** None, or not readable: neither sheet nor block, the podium still counts in the general. */
  leagues?: FormLeagues | null;
  /** Chaining the evening of « Mes pronos » (#1445): a save leads there. */
  chainNext?: ChainNext;
  /**
   * The podium on file lost an athlete (#3050), its step empty in `initial`: who and why, or an
   * empty list when that is unknown. Absent otherwise.
   */
  gaps?: PodiumGap[];
  /** The gender of the event, for the words of `gaps`. */
  gender?: EventGender;
}) {
  const [state, form] = useSafeActionState(savePredictionAction, initial, { saved: undefined });
  const router = useRouter();
  const [composed, setDraft] = useState(initial.draft);
  // Same rule as the picker: an athlete taken off the list since is no longer on the podium (#3064).
  const athleteIds = athletes.map((a) => a.athleteId);
  const draft = keepListed(composed, athleteIds);
  // Every athlete listed since the page opened: a refusal names the one who left (#3170).
  const [listed, setListed] = useState(athletes);
  const [names, setNames] = useState(() => namesOf(athletes));
  if (listed !== athletes) {
    setListed(athletes);
    setNames({ ...names, ...namesOf(athletes) });
  }
  // A mark belongs to its athlete: moving him on the podium keeps it.
  const [markValues, setMarkValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      SLOTS.flatMap(([slot]) => {
        const id = initial.draft[slot];
        return id ? [[id, initial.marks[slot]]] : [];
      }),
    ),
  );
  // The prediction in the database, as far as this page knows; null before the first save.
  const [onFile, setOnFile] = useState<TypedPrediction | null>(
    isComplete(initial.draft) ? initial : null,
  );
  // Bumped when a podium kept in the tab is restored: the picker starts again from it.
  const [restored, setRestored] = useState(0);
  const podiumRef = useRef<HTMLDivElement>(null);
  const keep = (next: { draft?: PodiumDraft; openedAthlete?: boolean }) =>
    keepPodium(eventId, { draft, openedAthlete: false, ...next });

  // Back from an athlete's page (#699): the podium being built is still there, in view.
  useEffect(() => {
    const kept = readKeptPodium(eventId, athleteIds);
    if (!kept) return;
    // Read once the page is on screen: the server cannot see this tab's storage.
    /* eslint-disable react-hooks/set-state-in-effect */
    setDraft(kept.draft);
    setRestored((n) => n + 1);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (kept.openedAthlete) {
      keepPodium(eventId, { ...kept, openedAthlete: false });
      requestAnimationFrame(() => podiumRef.current?.scrollIntoView({ block: "start" }));
    }
    // Only when the page opens: later changes come from the player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (state.saved || state.error === "PREDICTION_LOCKED") forgetPodium(eventId);
  }, [state, eventId]);
  const complete = isComplete(draft);
  // Locked while saving: the podium is shown read only from then on.
  const locked = state.error === "PREDICTION_LOCKED";
  // A mark refused is said next to the marks, not above the podium.
  const markError =
    state.error === "MARK_INVALID" || state.error === "MARK_OUT_OF_RANGE" ? state.error : undefined;
  const left = isListRefusal(state.error) ? unlisted(state.draft, athleteIds) : [];
  // Once their steps are filled again, the refusal is answered.
  const refusal = left.length > 0 && complete ? undefined : state.error;
  const refusalText =
    refusal &&
    (left.length > 0
      ? messages.podiumGap(
          left.map((id) => ({
            name: names[id] ?? "",
            reason: gaps?.find((g) => g.athleteId === id)?.reason,
          })),
          gender,
        )
      : messages.errors[refusal]);
  const error = markError ? undefined : refusalText;
  // The notice at the top of the screen, for each answer of a save (#700).
  const [notice, setNotice] = useState<Notice | null>(null);
  const [answered, setAnswered] = useState(state);
  // After the first save of a podium, the sheet offers the leagues once (#1068); later changes
  // go through the block under the podium.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetOffered, setSheetOffered] = useState(isComplete(initial.draft) || !!gaps);
  const offer = leagues && leagueOffer(leagues.list, leagues.requested);
  const origin = offer?.origin;
  const originCounted = !!leagues?.list.find((l) => l.id === origin)?.counted;
  // Coming from a league, the prediction counts there by default (#1147): added at each save.
  const addedTo = useRef<PredictionState | null>(null);
  useEffect(() => {
    if (!state.saved || !leagues || !origin || originCounted || addedTo.current === state) return;
    addedTo.current = state;
    const ids = [...leagues.list.filter((l) => l.counted).map((l) => l.id), origin];
    sendSafely(() => leagues.save(ids)).then((result) => {
      if (!result.error && offer?.mode === "none") revealJokers();
    });
  }, [state, leagues, origin, originCounted, offer?.mode]);
  if (answered !== state) {
    setAnswered(state);
    if (state.saved) setOnFile(state);
    if (state.saved && !sheetOffered && leagues && leagues.list.length > 0) {
      setSheetOffered(true);
      if (offer?.mode !== "none") setSheetOpen(true);
    }
    setNotice(state.saved ? { kind: "saved" } : state.error ? { kind: "error" } : null);
  }
  // A new podium saved offers the install once (#2597), after the leagues sheet if there is one.
  const [newPodium] = useState(!isComplete(initial.draft) && !gaps);
  const [installOpen, setInstallOpen] = useState(false);
  useEffect(() => {
    // Read from the device's storage, which only the browser has.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (newPodium && state.saved && !sheetOpen && takePodiumSheet()) setInstallOpen(true);
  }, [newPodium, state, sheetOpen]);
  // Chaining the evening (#1445): once saved, and the sheets closed, on to the next final; the
  // button says so meanwhile.
  const chainHref = chainNext?.href;
  useEffect(() => {
    if (!chainHref || !state.saved || sheetOpen || installOpen) return;
    const timer = setTimeout(() => router.push(chainHref), CHAIN_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [chainHref, state, sheetOpen, installOpen, router]);
  // The button shows the save until the player changes the podium or the marks.
  const [editedAfter, setEditedAfter] = useState<PredictionState | null>(null);
  // The podium shown may differ from the one on file: kept in the tab, or changed since (#2964).
  const markOf = (slot: keyof PodiumDraft) => markValues[draft[slot] ?? ""] ?? "";
  const marks =
    markUnit && markRange
      ? { first: markOf("first"), second: markOf("second"), third: markOf("third") }
      : onFile?.marks;
  const unsaved = !!onFile && !!marks && !samePrediction({ draft, marks }, onFile);
  const justSaved = state !== initial && state.saved === true && editedAfter !== state && !unsaved;
  const edited = () => setEditedAfter(state);

  return (
    <>
      <form {...form} onChange={edited} className="flex flex-col gap-4">
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="discipline" value={discipline} />
        {/* Once a podium is saved the tips only push it down (#493). */}
        {!isComplete(initial.draft) && !gaps && <FirstPredictionTips />}
        {/* Stays for a player who comes back; the notice is what announces a save. */}
        {/* A refused save hides it: the podium shown is not the one saved (#981). */}
        {!refusal && onFile && !unsaved && (
          <p className="mx-4 flex items-center gap-2 rounded-[14px] bg-game-win px-3.5 py-3 text-sm font-extrabold text-game-night">
            <Check className="size-[18px] shrink-0" strokeWidth={3} />
            {messages.prediction.saved}
          </p>
        )}
        {gaps && !onFile && !locked && (
          <div className="mx-4 rounded-[14px] bg-game-gold px-3.5 py-3 text-sm text-game-night">
            <p className="font-extrabold">{messages.prediction.incomplete}</p>
            <p className="break-words">
              {gaps.length > 0
                ? messages.podiumGap(gaps, gender)
                : messages.prediction.incompleteUnknown}
            </p>
          </div>
        )}
        {!refusal && unsaved && (
          <p className="mx-4 rounded-[14px] bg-game-gold px-3.5 py-3 text-sm font-extrabold text-game-night">
            {complete ? messages.prediction.unsaved : messages.prediction.unsavedIncomplete}
          </p>
        )}
        <div ref={podiumRef} id="podium" className="scroll-mt-4">
          <PodiumPicker
            key={restored}
            athletes={athletes}
            initialDraft={draft}
            error={error}
            disabled={locked}
            onChange={(next: PodiumDraft) => {
              setDraft(next);
              keep({ draft: next });
              edited();
            }}
            helpHref="/regles"
            oddsPay={paidRules(scale).odds}
            help={<ScaleRules scale={scale} jokers={jokersInPlay} level={3} idPrefix="rules-" />}
            athleteHref={(athlete) => athleteHref(athlete.slug, `/epreuves/${slug}`)}
            onOpenAthlete={() => keep({ openedAthlete: true })}
          />
        </div>
        {markUnit && markRange && !locked && (
          <MarkFields
            draft={draft}
            athletes={athletes}
            unit={markUnit}
            family={markFamily}
            range={markRange}
            discipline={discipline}
            tolerance={tolerance}
            initialDraft={initial.draft}
            initial={initial.marks}
            values={markValues}
            onChange={(id, text) => setMarkValues((v) => ({ ...v, [id]: text }))}
            serverError={markError}
          />
        )}
        {!locked && (
          <div className="px-4">
            <SaveButton
              complete={complete}
              saved={justSaved}
              savedLabel={
                chainNext &&
                (chainNext.last
                  ? messages.myPredictions.chain.done
                  : messages.myPredictions.chain.next)
              }
            />
          </div>
        )}
        <SaveNotice
          notice={notice}
          text={notice?.kind === "saved" ? messages.prediction.savedShort : refusalText}
          dismiss={setNotice}
        />
      </form>
      {installOpen && <PodiumInstallSheet onClose={() => setInstallOpen(false)} />}
      {leagues && leagues.list.length > 0 && (onFile || gaps) && !locked && (
        <>
          <PredictionLeaguesBlock
            leagues={leagues.list}
            locked={false}
            lockLabel={leagues.lockLabel}
            save={leagues.save}
            jokers={leagues.jokers}
            play={leagues.play}
            jokerEvent={leagues.jokerEvent}
          />
          <PredictionLeaguesSheet
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            onDone={() => {
              setSheetOpen(false);
              revealJokers();
            }}
            leagues={leagues.list}
            origin={origin}
            lockLabel={leagues.lockLabel}
            save={leagues.save}
          />
        </>
      )}
    </>
  );
}

type Notice = { kind: "saved" | "error" };

const namesOf = (athletes: PickerAthlete[]): Record<string, string> =>
  Object.fromEntries(athletes.map((a) => [a.athleteId, a.name]));

/** How long « Finale suivante… » stays before the next final opens: the save is seen first. */
const CHAIN_PAUSE_MS = 700;

/** Waiting, then saved, in the button itself: it sits where the player tapped. */
function SaveButton({
  complete,
  saved,
  savedLabel,
}: {
  complete: boolean;
  saved: boolean;
  /** Said once saved instead of « enregistré » (chaining the evening, #1445). */
  savedLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={!complete || pending}
      className={cn(
        "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-game-action px-4 text-[17px] font-extrabold text-white shadow-[0_5px_0_var(--game-action-shadow)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-game-ink disabled:opacity-50 disabled:shadow-none",
        saved && !pending && "bg-game-win text-game-night shadow-[0_5px_0_var(--game-win-text)]",
      )}
    >
      {pending ? (
        <>
          <span
            aria-hidden
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:hidden"
          />
          {messages.prediction.saving}
        </>
      ) : saved ? (
        (savedLabel ?? messages.prediction.savedShort)
      ) : (
        messages.prediction.save
      )}
    </button>
  );
}

/**
 * A short notice at the top of the screen, whatever the scroll position. Outside `main` (a
 * portal). An error is only shown here: the form says it as an alert next to the podium or the
 * marks, so it is announced once (#981).
 */
function SaveNotice({
  notice,
  text,
  dismiss,
}: {
  notice: Notice | null;
  /** None once the refusal is answered: nothing left to say. */
  text?: string;
  dismiss: (notice: null) => void;
}) {
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => dismiss(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);
  if (!notice || !text) return null;
  const error = notice.kind === "error";
  return createPortal(
    <div
      role={error ? undefined : "status"}
      aria-hidden={error || undefined}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]"
    >
      <p
        className={cn(
          "max-w-md rounded-2xl px-4 py-3 font-extrabold shadow-lg",
          error ? "bg-game-action text-white" : "bg-game-win text-game-night",
        )}
      >
        {text}
      </p>
    </div>,
    document.body,
  );
}

/** The one line under the fields saying how a mark is written: every field points to it. */
const FORMAT_ID = "mark-format";

const SLOTS = [
  ["first", "m1"],
  ["second", "m2"],
  ["third", "m3"],
] as const;

/** One optional mark per athlete placed on the podium (none for « autre athlète »). */
function MarkFields({
  draft,
  athletes,
  unit,
  family,
  range,
  discipline,
  tolerance,
  initialDraft,
  initial,
  values,
  onChange,
  serverError,
}: {
  draft: PodiumDraft;
  athletes: PickerAthlete[];
  unit: MarkUnit;
  family?: DisciplineFamily;
  range: MarkRange;
  discipline: string;
  tolerance?: number;
  initialDraft: PodiumDraft;
  initial: MarkTexts;
  /** The marks typed so far, by athlete id. */
  values: Record<string, string>;
  onChange: (athleteId: string, text: string) => void;
  /** The save refused a mark: every field says why, the podium stays as composed. */
  serverError?: "MARK_INVALID" | "MARK_OUT_OF_RANGE";
}) {
  // The marks on file: kept as they are even when the bounds changed since (#2552).
  const keptOf = (id: string) => {
    const saved = SLOTS.find(([slot]) => initialDraft[slot] === id);
    return saved ? parseMark(initial[saved[0]], unit) : null;
  };
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const placed = SLOTS.flatMap(([slot, name]) => {
    const athlete = athletes.find((a) => a.athleteId === draft[slot]);
    return athlete && athlete.athleteId !== OTHER_ATHLETE ? [{ slot, name, athlete }] : [];
  });
  if (placed.length === 0) return null;

  const format = markFormat(unit, range);
  const problemOf = (id: string) => {
    const text = (values[id] ?? "").trim();
    if (text === "") return null;
    const read = readMark(text, unit, range, keptOf(id));
    if (read === "bad_mark") return messages.errors.MARK_INVALID;
    if (read === "out_of_range") {
      return messages.picker.markOutOfRange(
        messages.picker.rangeMark(range.min, unit),
        messages.picker.rangeMark(range.max, unit),
        discipline,
      );
    }
    return null;
  };
  const shown = (id: string) => (checked[id] || serverError ? problemOf(id) : null);
  // The database may refuse a mark the form found fine: then it is said once, under the fields.
  const unexplained = serverError && placed.every(({ athlete }) => !problemOf(athlete.athleteId));

  return (
    <fieldset
      aria-labelledby="marks-title"
      className="mx-4 flex flex-col gap-2.5 rounded-[18px] bg-game-card p-3.5 ring-1 ring-game-edge"
    >
      <h2 id="marks-title" className="font-game text-[22px] leading-none font-black uppercase">
        {messages.picker.marksTitle}
      </h2>
      {tolerance !== undefined && (
        <p className="text-sm text-game-ink-soft">
          {messages.picker.marksHint(messages.picker.tolerance(tolerance, unit))}
        </p>
      )}
      {placed.map(({ slot, name, athlete }) => {
        const id = athlete.athleteId;
        const problem = shown(id);
        const errorId = `mark-error-${slot}`;
        const labelId = `mark-label-${slot}`;
        return (
          <div key={slot} className="flex flex-col gap-1">
            <label className="flex items-center gap-3">
              <span id={labelId} className="min-w-0 flex-1 text-[15px] font-bold break-words">
                {athlete.name}
              </span>
              <input
                name={name}
                inputMode={markInputMode(unit, family)}
                maxLength={MARK_MAX_LENGTH}
                autoComplete="off"
                value={values[id] ?? ""}
                onChange={(e) => onChange(id, e.target.value)}
                onBlur={() => setChecked((c) => ({ ...c, [id]: true }))}
                aria-labelledby={labelId}
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? `${FORMAT_ID} ${errorId}` : FORMAT_ID}
                placeholder={markExample(unit, range, family, discipline)}
                className="h-12 w-28 rounded-xl border-2 border-game-edge-strong bg-game-page px-3 text-right font-game text-[22px] font-extrabold aria-invalid:border-game-alert-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-game-ink"
              />
            </label>
            {problem && (
              <p
                id={errorId}
                role="alert"
                className="text-right text-sm font-semibold text-game-alert-text"
              >
                {problem}
              </p>
            )}
          </div>
        );
      })}
      <p id={FORMAT_ID} className="text-xs text-game-ink-soft">
        {messages.picker.markFormat[format]}
      </p>
      {unexplained && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[serverError]}
        </p>
      )}
    </fieldset>
  );
}
