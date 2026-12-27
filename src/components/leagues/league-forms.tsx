"use client";

import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { Bib } from "@/components/game/bib";
import { GAME_DANGER_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { Flag } from "@/components/game/icons";
import { LEAGUE_NAME_MAX } from "@/domain/league";
import type { LeagueFamily } from "@/domain/league-families";
import type { JokerValues } from "@/domain/joker-values";
import {
  JOKER_SETS,
  PUBLIC_LEAGUE_JOKERS,
  excessCards,
  handAtFirst,
  missingAtFirst,
} from "@/domain/league-joker-choice";
import type { PredictionJoker } from "@/domain/league-jokers";
import type { PickableCompetition } from "@/domain/season-picker";

import { CODE_BIB_DIGITS, CODE_BIB_PAPER } from "./code-bib";
import { LeagueFamilyPicker } from "./league-family-picker";
import { JokerChoicePicker } from "./joker-choice";
import { SeasonCompetitionPicker } from "./season-competition-picker";

import {
  addLeagueCompetitionAction,
  addLeagueFamilyAction,
  createLeagueAction,
  joinPublicLeagueAction,
  reportLeagueAction,
  handOverLeagueAction,
  joinLeagueAction,
  leaveLeagueAction,
  changeLeagueCodeAction,
  rejoinLeagueAction,
  removeLeagueMemberAction,
  showLeagueInviteAction,
  changeLeagueJokersAction,
  type LeagueFormState,
} from "@/app/ligues/actions";
import { PlayFieldset } from "@/components/sanctions/suspension";
import type { Outfit } from "@/domain/outfit";

/** The name of the league, in a field of the Jeu direction: 40 characters at most. */
export function LeagueNameField({
  error,
  value,
  label = messages.leagues.nameLabel,
  hint = messages.leagues.nameHint,
}: {
  error?: string;
  value: string;
  label?: string;
  hint?: string;
}) {
  const describedBy = error ? "name-error name-hint" : "name-hint";
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="name" className="text-sm font-bold">
        {label}
      </label>
      <input
        id="name"
        name="name"
        defaultValue={value}
        maxLength={LEAGUE_NAME_MAX}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`h-[52px] rounded-[14px] border-2 bg-game-inset px-3.5 text-base font-medium text-game-ink focus-visible:border-game-gold-stroke focus-visible:outline-none ${
          error ? "border-game-alert-text" : "border-game-edge-strong"
        }`}
      />
      {error && (
        <p id="name-error" role="alert" className="text-sm font-semibold text-game-alert-text">
          {error}
        </p>
      )}
      <p id="name-hint" className="text-[13px] text-game-ink-soft">
        {hint}
      </p>
    </div>
  );
}

/** « Ligue publique » as a switch with its text; a checkbox underneath, so the form sends it. */
export function PublicSwitch({
  defaultChecked,
  label = messages.leagues.publicLabel,
  hint = messages.leagues.publicHint,
  onChange,
}: {
  defaultChecked: boolean;
  label?: string;
  hint?: string;
  /** Told when it is switched (the jokers of a public league are fixed, #2043). */
  onChange?: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-game-card p-3.5 ring-1 ring-game-edge has-focus-visible:ring-2 has-focus-visible:ring-game-gold-stroke">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[15px] font-extrabold">{label}</span>
        <span id="public-hint" className="text-[13px] leading-snug text-game-ink-soft">
          {hint}
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        name="public"
        value="1"
        defaultChecked={defaultChecked}
        onChange={onChange ? (e) => onChange(e.currentTarget.checked) : undefined}
        aria-describedby="public-hint"
        className="relative h-8 w-[52px] shrink-0 cursor-pointer appearance-none rounded-2xl bg-game-edge-strong outline-none transition-colors after:absolute after:top-[3px] after:left-[3px] after:size-[26px] after:rounded-full after:bg-white after:transition-transform checked:bg-game-win checked:after:translate-x-5 motion-reduce:transition-none motion-reduce:after:transition-none"
      />
    </label>
  );
}

/**
 * The name of the league, the events it counts, whether anyone may join it, then its competitions
 * (#721), the jokers it gives and the ranking rule, in the Jeu direction (#1617): the picker of
 * the Manager, on the same page, so the name typed is never lost. At least one competition, not
 * finished (#614); the picker ends with the submit button. The creator of a private league picks
 * its 5 jokers, « Classique » untouched (#2043); a public league shows its 4 fixed ones.
 */
export function CreateLeagueForm({
  competitions,
  chosen,
  isPublic = false,
  jokers = [],
  freshJokers = [],
  jokerValues,
}: {
  /** The competitions a league can count: not finished. */
  competitions: PickableCompetition[];
  /** Ticked from the start (the slugs given in the address). */
  chosen: string[];
  /** Switched on from the start (the home's « Créer une ligue publique », #369). */
  isPublic?: boolean;
  /** The jokers the admin turned on, the cards to pick from (#2043). */
  jokers?: readonly PredictionJoker[];
  /** Among them, the ones turned on recently: « Nouveau » (#2043). */
  freshJokers?: readonly PredictionJoker[];
  /** The joker values in force, on the cards (#1311). */
  jokerValues: JokerValues;
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(createLeagueAction, {
    value: "",
    isPublic,
  });
  const [ready, setReady] = useState(true);
  const [isPublicNow, setPublicNow] = useState(state.isPublic ?? false);
  const [missing, setMissing] = useState(() => missingAtFirst(JOKER_SETS.classic, jokers));
  const jokersMissing = !isPublicNow && jokers.length > 0 && missing > 0;
  return (
    <PlayFieldset>
      <form action={action} noValidate className="flex flex-col gap-[22px]">
        <LeagueNameField
          value={state.value}
          error={state.error ? messages.errors[state.error] : undefined}
        />
        <LeagueFamilyPicker
          key={state.families?.join() ?? ""}
          defaultFamilies={state.families}
          onReadyChange={setReady}
        />
        <PublicSwitch defaultChecked={state.isPublic ?? false} onChange={setPublicNow} />
        <SeasonCompetitionPicker
          competitions={competitions}
          chosen={chosen}
          name="competition"
          minimum={1}
          label={messages.leagues.competitionsTitle}
          empty={messages.leagues.createNone}
          submitLabel={
            jokersMissing
              ? messages.leagueJokers.choose.missing(missing)
              : messages.leagues.createSubmit
          }
          pendingLabel={messages.leagues.creating}
          blocked={!ready || jokersMissing}
          footer={
            <>
              {jokers.length > 0 && (
                <JokerChoicePicker
                  key={state.jokers?.join() ?? ""}
                  available={jokers}
                  fresh={freshJokers}
                  values={jokerValues}
                  initial={state.jokers}
                  isPublic={isPublicNow}
                  publicJokers={PUBLIC_LEAGUE_JOKERS.filter((j) => jokers.includes(j))}
                  onMissingChange={setMissing}
                />
              )}
              <p className="text-[13px] leading-snug text-game-ink-soft">{messages.leagues.how}</p>
            </>
          }
        />
      </form>
    </PlayFieldset>
  );
}

/**
 * « Rejoindre »: the code is typed on a bib, six characters, capitals (#1617). It leads to the
 * invite page first, which shows the league's jokers before « Rejoindre la ligue » (#2043).
 */
export function JoinLeagueForm({ initialCode = "" }: { initialCode?: string }) {
  const [state, action] = useActionState<LeagueFormState, FormData>(showLeagueInviteAction, {
    value: initialCode,
  });
  const error = state.error ? messages.errors[state.error] : undefined;
  return (
    <PlayFieldset>
      <form action={action} noValidate className="flex flex-col gap-[18px]">
        <div className="flex flex-col gap-2">
          <div className={CODE_BIB_PAPER}>
            <div aria-hidden="true" className="h-4 bg-game-action" />
            <label
              htmlFor="code"
              className="block px-3.5 pt-2.5 text-[13px] font-bold text-game-track-ink"
            >
              {messages.leagues.codeLabel}
            </label>
            <input
              id="code"
              name="code"
              defaultValue={state.value}
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={messages.leagues.codePlaceholder}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "code-error code-hint" : "code-hint"}
              className={`${CODE_BIB_DIGITS} h-[72px] w-full min-w-0 bg-transparent px-2 text-center text-[50px] tracking-[8px] text-game-bib-ink placeholder:text-game-bib-ink/30 focus-visible:outline-none`}
            />
          </div>
          {error && (
            <p id="code-error" role="alert" className="text-sm font-semibold text-game-alert-text">
              {error}
            </p>
          )}
          <p id="code-hint" className="text-[13px] text-game-ink-soft">
            {messages.leagues.codeHint}
          </p>
        </div>
        <SubmitButton
          variant="game"
          pendingLabel={messages.leagues.codeChecking}
          className="min-h-14 w-full rounded-2xl text-[17px]"
        >
          {messages.leagues.codeNext}
        </SubmitButton>
      </form>
    </PlayFieldset>
  );
}

/** One button to join from an invite link; a wrong code shows its message. */
export function JoinByLinkForm({ code }: { code: string }) {
  const [state, action] = useActionState<LeagueFormState, FormData>(joinLeagueAction, {
    value: code,
  });
  return (
    <PlayFieldset>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="code" value={code} />
        <input type="hidden" name="back" value={`/rejoindre/${code}`} />
        {state.error && (
          <p role="alert" className="text-sm font-semibold text-game-alert-text">
            {messages.errors[state.error]}
          </p>
        )}
        <SubmitButton pendingLabel={messages.leagues.joining}>
          {messages.leagues.joinSubmit}
        </SubmitButton>
      </form>
    </PlayFieldset>
  );
}

/** A red outline: the buttons that take someone out of a league (#1202). */
const DANGER_OUTLINE = GAME_DANGER_BUTTON;

/**
 * « Quitter la ligue » (#1202). With `confirm` (a member who keeps their place), a box under the
 * button says what stays, with « Rester » and « Quitter »; without (the creator alone, whose league
 * is deleted), the button leaves at once. `rank` and `points` are what « Mes ligues » tells after.
 */
export function LeaveLeagueForm({
  leagueId,
  confirm,
}: {
  leagueId: string;
  confirm?: { leagueName: string; rank: number | null; points: number };
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(leaveLeagueAction, {
    value: leagueId,
  });
  const [asking, setAsking] = useState(false);
  const error = state.error && (
    <p role="alert" className="text-sm font-semibold text-game-alert-text">
      {messages.errors[state.error]}
    </p>
  );
  if (confirm && !asking) {
    return (
      <div className="flex flex-col gap-2">
        {error}
        <button
          type="button"
          onClick={() => setAsking(true)}
          className={`${DANGER_OUTLINE} w-full`}
        >
          {messages.leagues.leave}
        </button>
      </div>
    );
  }
  return (
    <form
      action={action}
      className={
        confirm
          ? "flex flex-col gap-3 rounded-2xl border-2 border-game-alert-text bg-game-card p-3.5"
          : "flex flex-col gap-2"
      }
    >
      <input type="hidden" name="leagueId" value={leagueId} />
      {confirm && (
        <>
          {confirm.rank !== null && <input type="hidden" name="rank" value={confirm.rank} />}
          <input type="hidden" name="points" value={confirm.points} />
          <p role="status" className="text-sm">
            {messages.leagues.leaveConfirm(confirm.leagueName, confirm.points)}
          </p>
        </>
      )}
      {error}
      {confirm ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setAsking(false)} className={GAME_OUTLINE_BUTTON}>
            {messages.leagues.stay}
          </button>
          <SubmitButton pendingLabel={messages.leagues.leaving} variant="game">
            {messages.leagues.leaveSubmit}
          </SubmitButton>
        </div>
      ) : (
        <SubmitButton pendingLabel={messages.leagues.leaving} variant="game">
          {messages.leagues.leave}
        </SubmitButton>
      )}
    </form>
  );
}

/**
 * « Retirer » on a member's line (#1202), for the creator: a box under the line says their points
 * and place stay and a place frees up, with « Annuler » and « Retirer ».
 */
export function RemoveMemberForm({
  leagueId,
  userId,
  pseudo,
  points,
}: {
  leagueId: string;
  userId: string;
  pseudo: string;
  points: number;
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(removeLeagueMemberAction, {
    value: userId,
  });
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        aria-label={messages.leagues.removeLabel(pseudo)}
        className={`${DANGER_OUTLINE} shrink-0 px-4 text-sm`}
      >
        {messages.leagues.remove}
      </button>
    );
  }
  return (
    <form
      action={action}
      className="flex basis-full flex-col gap-3 rounded-2xl border-2 border-game-alert-text bg-game-page p-3.5"
    >
      <input type="hidden" name="leagueId" value={leagueId} />
      <input type="hidden" name="userId" value={userId} />
      <p role="status" className="text-sm">
        {messages.leagues.removeConfirm(pseudo, points)}
      </p>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setAsking(false)} className={GAME_OUTLINE_BUTTON}>
          {messages.leagues.removeCancel}
        </button>
        <SubmitButton pendingLabel={messages.leagues.removing} variant="game">
          {messages.leagues.remove}
        </SubmitButton>
      </div>
    </form>
  );
}

/** « Revenir dans la ligue » after leaving it (#1202). */
export function RejoinLeagueForm({ leagueId }: { leagueId: string }) {
  const [state, action] = useActionState<LeagueFormState, FormData>(rejoinLeagueAction, {
    value: leagueId,
  });
  return (
    <PlayFieldset>
      <form action={action} className="flex flex-col gap-2">
        <input type="hidden" name="leagueId" value={leagueId} />
        {state.error && (
          <p role="alert" className="text-sm font-semibold text-game-alert-text">
            {messages.errors[state.error]}
          </p>
        )}
        <SubmitButton pendingLabel={messages.leagues.comingBack} variant="outline">
          {messages.leagues.comeBack}
        </SubmitButton>
      </form>
    </PlayFieldset>
  );
}

/** « Nouveau code » for the creator (#1202): the old code no longer lets anyone in. */
export function ChangeLeagueCodeForm({ leagueId }: { leagueId: string }) {
  const [state, action] = useActionState<LeagueFormState, FormData>(changeLeagueCodeAction, {
    value: leagueId,
  });
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="leagueId" value={leagueId} />
      <p className="text-sm text-game-ink-soft">{messages.leagues.newCodeNote}</p>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton
        pendingLabel={messages.leagues.changingCode}
        variant="outline"
        className="min-h-11 w-auto self-start border-0 bg-transparent px-0 font-bold text-game-ink underline underline-offset-4 hover:bg-transparent"
      >
        {messages.leagues.newCode}
      </SubmitButton>
    </form>
  );
}

export function HandOverForm({
  leagueId,
  members,
}: {
  leagueId: string;
  members: { userId: string; pseudo: string; outfit: Outfit }[];
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(handOverLeagueAction, {
    value: "",
  });
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="leagueId" value={leagueId} />
      <fieldset className="overflow-hidden rounded-3xl ring-1 ring-game-edge">
        <legend className="sr-only">{messages.leagues.handOverSubtitle}</legend>
        {members.map((m) => (
          <label
            key={m.userId}
            className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-game-edge bg-game-card px-3.5 last:border-b-0 has-checked:bg-game-tab has-checked:text-game-tab-ink has-focus-visible:ring-2 has-focus-visible:ring-game-gold"
          >
            <input
              type="radio"
              name="newOwner"
              value={m.userId}
              defaultChecked={state.value === m.userId}
              required
              className="size-6 accent-game-gold"
            />
            <Bib number={String(m.outfit.number)} band={m.outfit.color} size="sm" />
            <span className="min-w-0 flex-1 break-words font-bold">{m.pseudo}</span>
          </label>
        ))}
      </fieldset>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton
        variant="game"
        className="min-h-14 w-full"
        pendingLabel={messages.leagues.handingOver}
      >
        {messages.leagues.handOverSubmit}
      </SubmitButton>
    </form>
  );
}

/**
 * The creator picks a coming competition that the league does not count yet. Shown only when
 * there is one (`LeagueCompetitions` says so otherwise).
 */
export function AddLeagueCompetitionForm({
  leagueId,
  choices,
}: {
  leagueId: string;
  choices: { slug: string; name: string }[];
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(addLeagueCompetitionAction, {
    value: choices[0]?.slug ?? "",
  });
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="leagueId" value={leagueId} />
      <label htmlFor="add-competition" className="text-sm font-bold text-game-ink">
        {messages.leagues.addLabel}
      </label>
      <select
        id="add-competition"
        name="competition"
        defaultValue={state.value}
        aria-invalid={state.error ? true : undefined}
        aria-describedby={state.error ? "add-competition-error" : undefined}
        className="min-h-12 rounded-2xl border-2 border-game-edge-strong bg-game-card px-3 text-base text-game-ink focus-visible:border-game-gold focus-visible:outline-none"
      >
        {choices.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
      {state.error && (
        <p
          id="add-competition-error"
          role="alert"
          className="text-sm font-semibold text-accent-text"
        >
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton pendingLabel={messages.leagues.adding} variant="game">
        {messages.leagues.addSubmit}
      </SubmitButton>
    </form>
  );
}

/** From an event: adds its competition to one of the player's leagues, then comes back. */
export function AddToMyLeagueForm({
  leagueId,
  leagueName,
  competitionSlug,
  back,
}: {
  leagueId: string;
  leagueName: string;
  competitionSlug: string;
  back: string;
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(addLeagueCompetitionAction, {
    value: competitionSlug,
  });
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="leagueId" value={leagueId} />
      <input type="hidden" name="competition" value={competitionSlug} />
      <input type="hidden" name="back" value={back} />
      <SubmitButton pendingLabel={messages.leagues.adding} variant="muted">
        {messages.prediction.leagueAdd(leagueName)}
      </SubmitButton>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
    </form>
  );
}

/**
 * « Rejoindre » (red game button, #1616) beside a public league; with `label`, the one of the
 * official league (#553): full width, named by `label` for screen readers.
 */
export function JoinPublicLeagueForm({
  leagueId,
  name,
  label,
}: {
  leagueId: string;
  name: string;
  /** Full width, for the official league: what a screen reader hears. */
  label?: string;
}) {
  const [state, action, pending] = useActionState<LeagueFormState, FormData>(
    joinPublicLeagueAction,
    { value: leagueId },
  );
  return (
    <PlayFieldset>
      <form
        action={action}
        className={label ? "flex flex-col gap-1" : "flex shrink-0 flex-col gap-1"}
      >
        <input type="hidden" name="leagueId" value={leagueId} />
        <button
          type="submit"
          disabled={pending}
          aria-label={label ?? messages.leagues.publicJoinLabel(name)}
          className={`inline-flex items-center justify-center rounded-xl bg-game-action px-4 font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold disabled:opacity-60 ${label ? "min-h-12 w-full text-[15px] shadow-[0_4px_0_var(--game-action-shadow)]" : "min-h-11 text-sm"}`}
        >
          {pending ? messages.leagues.publicJoining : messages.leagues.publicJoin}
        </button>
        {state.error && (
          <p
            role="alert"
            className="rounded bg-game-night px-2 py-1 text-xs font-semibold text-game-alert-text"
          >
            {messages.errors[state.error]}
          </p>
        )}
      </form>
    </PlayFieldset>
  );
}

/**
 * Reports a public league to the admin (#321): once done, says thanks. `flag`: a 44 px flag
 * button (#1616) instead of the text link, its name unchanged for screen readers.
 */
export function ReportLeagueForm({
  leagueId,
  name,
  flag = false,
}: {
  leagueId: string;
  name: string;
  flag?: boolean;
}) {
  const [state, action, pending] = useActionState<LeagueFormState, FormData>(reportLeagueAction, {
    value: leagueId,
  });
  if (state.reported) {
    return (
      <p role="status" className="text-sm font-semibold text-game-win-text">
        {messages.leagues.reported}
      </p>
    );
  }
  return (
    <PlayFieldset>
      <form action={action} className="flex flex-col items-end">
        <input type="hidden" name="leagueId" value={leagueId} />
        <button
          type="submit"
          disabled={pending}
          aria-label={messages.leagues.reportLabel(name)}
          className={
            flag
              ? "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-game-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold disabled:opacity-60"
              : "inline-flex min-h-11 items-center text-sm font-semibold text-game-ink-soft underline underline-offset-4 disabled:opacity-60"
          }
        >
          {flag ? (
            <Flag className="size-[18px]" />
          ) : pending ? (
            messages.leagues.reporting
          ) : (
            messages.leagues.report
          )}
        </button>
        {state.error && (
          <p role="alert" className="text-xs font-semibold text-accent-text">
            {messages.errors[state.error]}
          </p>
        )}
      </form>
    </PlayFieldset>
  );
}

/** The creator adds one family (#613); it counts from now on, for the coming events only. */
export function AddLeagueFamilyForm({
  leagueId,
  family,
}: {
  leagueId: string;
  family: LeagueFamily;
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(addLeagueFamilyAction, {
    value: family,
  });
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="leagueId" value={leagueId} />
      <input type="hidden" name="family" value={family} />
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton
        variant="game"
        className="min-h-14 w-full"
        pendingLabel={messages.leagues.addingFamily}
      >
        {messages.leagues.addFamilySubmit(messages.leagues.family[family])}
      </SubmitButton>
    </form>
  );
}

/**
 * « Changer les jokers » (#2043, boards/2043 `ModifierPronos`): the creator picks the 5 cards
 * again, until the first lock of the league; the button tells how many cards are missing.
 */
export function ChangeLeagueJokersForm({
  leagueId,
  current,
  available,
  fresh = [],
  jokerValues,
}: {
  leagueId: string;
  current: readonly PredictionJoker[];
  available: readonly PredictionJoker[];
  /** The jokers turned on recently: « Nouveau » (#2043). */
  fresh?: readonly PredictionJoker[];
  /** The joker values in force, on the cards (#1311). */
  jokerValues: JokerValues;
}) {
  const [state, action] = useActionState<LeagueFormState, FormData>(changeLeagueJokersAction, {
    value: leagueId,
  });
  const [missing, setMissing] = useState(() => missingAtFirst(current, available));
  const [excess, setExcess] = useState(() => excessCards(handAtFirst(current, available)));
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="leagueId" value={leagueId} />
      <JokerChoicePicker
        key={state.jokers?.join() ?? ""}
        available={available}
        fresh={fresh}
        values={jokerValues}
        initial={state.jokers ?? current}
        onMissingChange={(m, e) => {
          setMissing(m);
          setExcess(e);
        }}
        note={messages.leagueJokers.edit.note}
      />
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      {available.length > 0 && (
        <SubmitButton
          variant="game"
          pendingLabel={messages.leagueJokers.edit.saving}
          disabled={missing > 0 || excess > 0}
          className="min-h-14 w-full rounded-2xl text-[17px]"
        >
          {excess > 0
            ? messages.leagueJokers.choose.excess(excess)
            : missing > 0
              ? messages.leagueJokers.choose.missing(missing)
              : messages.leagueJokers.edit.save}
        </SubmitButton>
      )}
    </form>
  );
}
