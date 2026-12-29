"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import type { Club } from "@/application/clubs";
import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { ClubPicker, type ClubPickerValue } from "@/components/account/club-picker";
import { FamilyRankingSwitch } from "@/components/account/family-ranking-switch";
import { SubmitButton } from "@/components/account/submit-button";
import { Animal } from "@/components/band/animal";
import { FigurePreview } from "@/components/profile/figure-preview";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { Outfit } from "@/domain/outfit";
import { PROFILE_FAMILIES, profileFamilyAnimal } from "@/domain/profile-reminder";
import { cn } from "@/lib/utils";
import { useSafeActionState } from "@/lib/use-safe-action-state";
import { sendSafely } from "@/lib/safe-action";

const text = messages.playerHome.completeProfile;

/** The red game button (#1608): the same in both themes. */
const ACTION =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-game-action px-4 text-lg font-extrabold text-white shadow-[0_4px_0_var(--game-action-shadow)] focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-0.5 active:shadow-[0_2px_0_var(--game-action-shadow)] disabled:opacity-60 motion-reduce:active:translate-y-0";
const QUIET =
  "inline-flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-game-edge-strong px-4 text-base font-bold text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none";

/** What the card holds, kept when the save fails. */
export type CompleteProfileState = ClubPickerValue & {
  families: string[];
  /** « Apparaître dans le classement de ma famille » (#1342), off by default. */
  familyRanking?: boolean;
  done?: boolean;
  error?: ErrorCode;
};

export const EMPTY_COMPLETE_PROFILE: CompleteProfileState = {
  club: null,
  newClubName: "",
  newClubCity: "",
  families: [],
};

const CLUB_ERRORS: ErrorCode[] = ["CLUB_NAME_INVALID", "CLUB_NAME_BANNED", "CLUB_UNKNOWN"];

/** The club's name as the picker holds it: the one picked, else the one typed. */
function clubNameOf(state: ClubPickerValue): string {
  return state.club?.name ?? state.newClubName;
}

/**
 * « Complète ton profil » (#540, #801, #889), under « Ta prochaine action » while the player has
 * neither a club nor a discipline: a compact card whose « Compléter » opens a sheet in two steps.
 * « Mon club » prints the club under the player as it is chosen; « Mes épreuves » lights the
 * animals of the band, one per family. Both steps sit in one form, so « Retour » and closing the
 * sheet keep what was chosen. « Plus tard » hides the card for 30 days.
 */
export function CompleteProfileCard({
  ask = true,
  firstPodium,
  outfit,
  pseudo,
  initial = EMPTY_COMPLETE_PROFILE,
  search,
  save,
  later,
}: {
  /** False once the profile is complete or put off: the card shows nothing, unless its sheet
   * still holds the confirmation of the save. */
  ask?: boolean;
  /** Just after the first prediction: a green banner above the card. */
  firstPodium: boolean;
  outfit: Outfit;
  pseudo: string;
  initial?: CompleteProfileState;
  search: (query: string) => Promise<Club[]>;
  save: (state: CompleteProfileState, data: FormData) => Promise<CompleteProfileState>;
  later: () => Promise<void>;
}) {
  const [state, form] = useSafeActionState(save, initial);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [clubName, setClubName] = useState(clubNameOf(initial));
  const [answered, setAnswered] = useState(state);
  const [, startTransition] = useTransition();

  const error = state.error ? messages.errors[state.error] : undefined;
  const clubError = state.error && CLUB_ERRORS.includes(state.error) ? error : undefined;
  // A new answer from the server: a club error takes the player back to the club step.
  if (answered !== state) {
    setAnswered(state);
    if (clubError) setStep(1);
  }

  const putOff = () => {
    setHidden(true);
    setOpen(false);
    startTransition(async () => {
      // Lost on the way: the card comes back at the next visit.
      await sendSafely(later);
    });
  };
  const close = () => setOpen(false);
  // After the save, the home re-renders with `ask` false: the sheet keeps its confirmation until
  // the player closes it (#889).
  if (hidden || (state.done && !open) || (!ask && !state.done)) return null;

  const laterButton = (
    <button type="button" onClick={putOff} aria-label={text.laterLabel} className={QUIET}>
      {text.later}
    </button>
  );

  return (
    <div className="flex flex-col gap-2.5">
      {firstPodium ? (
        <p
          role="status"
          className="rounded-2xl border-2 border-game-win bg-game-card px-3.5 py-3 text-sm font-bold text-game-win-text"
        >
          {text.firstPodium}
        </p>
      ) : null}
      {state.done ? null : (
        <section
          aria-labelledby="complete-profile"
          className="flex items-center gap-2 rounded-2xl border-2 border-game-edge bg-game-card py-2 pr-2 pl-4 text-game-ink"
        >
          <h2
            id="complete-profile"
            className="min-w-0 flex-1 font-game text-lg font-black uppercase leading-tight break-words"
          >
            {text.title}
          </h2>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={open}
            className={cn(ACTION, "w-auto shrink-0 text-base")}
          >
            {text.open}
          </button>
          <button
            type="button"
            aria-label={text.laterLabel}
            title={text.later}
            onClick={putOff}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-2xl leading-none text-game-ink-soft hover:bg-game-inset focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold"
          >
            <span aria-hidden="true">×</span>
          </button>
        </section>
      )}
      <BottomSheet open={open} onClose={close} title={text.title} game>
        {state.done ? (
          <div className="flex flex-col items-center gap-4 pb-2">
            <FigurePreview outfit={outfit} pseudo={pseudo} club={clubName || undefined} />
            <p
              role="status"
              className="w-full rounded-2xl border-2 border-game-win bg-game-inset px-3.5 py-3 text-center text-sm font-bold text-game-win-text"
            >
              {text.done}
            </p>
          </div>
        ) : (
          <form {...form} noValidate className="flex flex-col gap-4">
            <section
              aria-labelledby="complete-profile-club"
              hidden={step !== 1}
              className="flex flex-col gap-4"
            >
              <StepTitle id="complete-profile-club" n={1} title={text.clubTitle} />
              <p className="text-sm text-game-ink-soft">{text.clubText}</p>
              <div className="flex justify-center">
                <FigurePreview outfit={outfit} pseudo={pseudo} club={clubName || undefined} />
              </div>
              <ClubPicker
                initial={{
                  club: state.club,
                  newClubName: state.newClubName,
                  newClubCity: state.newClubCity,
                }}
                search={search}
                error={clubError}
                onClubName={setClubName}
                game
              />
              <p className="text-sm text-game-ink-soft">{text.visible}</p>
              <button type="button" onClick={() => setStep(2)} className={ACTION}>
                {text.next}
              </button>
              {laterButton}
            </section>
            <section
              aria-labelledby="complete-profile-families"
              hidden={step !== 2}
              className="flex flex-col gap-4"
            >
              <StepTitle id="complete-profile-families" n={2} title={text.familiesTitle} />
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 text-sm text-game-ink-soft">{text.familiesText}</legend>
                <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
                  {PROFILE_FAMILIES.map(({ family }) => {
                    const animal = profileFamilyAnimal(family);
                    return (
                      <label key={family} className="group cursor-pointer">
                        <input
                          type="checkbox"
                          name="family"
                          value={family}
                          defaultChecked={state.families.includes(family)}
                          className="peer sr-only"
                        />
                        <span
                          data-family-tile
                          className={cn(
                            "relative flex min-h-11 flex-col items-center gap-1 rounded-2xl border-2 border-game-edge bg-game-inset px-1.5 py-2 text-center text-game-ink",
                            "motion-safe:transition-colors motion-safe:duration-150",
                            "peer-checked:border-game-night peer-checked:bg-game-highlight dark:peer-checked:border-game-gold dark:peer-checked:bg-game-card peer-focus-visible:ring-4 peer-focus-visible:ring-game-gold",
                            "[&>svg]:opacity-45 [&>svg]:grayscale peer-checked:[&>svg]:opacity-100 peer-checked:[&>svg]:grayscale-0",
                            "motion-safe:[&>svg]:transition motion-safe:[&>svg]:duration-200",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute top-1 right-1 hidden size-5 items-center justify-center rounded-full bg-game-gold text-xs font-extrabold text-game-night group-has-[:checked]:flex"
                          >
                            ✓
                          </span>
                          <Animal kind={animal} size="medium" />
                          <span className="font-game text-base font-black uppercase leading-tight break-words">
                            {messages.band.animals[animal]}
                          </span>
                          <span className="text-xs leading-tight text-game-ink-soft break-words">
                            {text.family[family]}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <Link
                  href="/profil/modifier"
                  className="inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4 text-game-ink"
                >
                  {text.precise}
                </Link>
              </fieldset>
              <FamilyRankingSwitch defaultOn={state.familyRanking ?? false} game />
              {error && !clubError ? (
                <p
                  role="alert"
                  className="rounded-2xl border-2 border-game-alert-text bg-game-inset p-4 font-semibold text-game-alert-text"
                >
                  {error}
                </p>
              ) : null}
              <SubmitButton pendingLabel={text.saving} variant="game">
                {text.save}
              </SubmitButton>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setStep(1)} className={QUIET}>
                  {text.back}
                </button>
                {laterButton}
              </div>
            </section>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}

function StepTitle({ id, n, title }: { id: string; n: 1 | 2; title: string }) {
  return (
    <h3 id={id} className="flex flex-col gap-2">
      <span aria-hidden="true" className="flex gap-1.5">
        {[1, 2].map((i) => (
          <span
            key={i}
            data-done={i <= n}
            className="h-1.5 flex-1 rounded-full bg-game-edge data-[done=true]:bg-game-night dark:data-[done=true]:bg-game-gold"
          />
        ))}
      </span>
      <span className="text-xs font-bold uppercase tracking-wide text-game-ink-soft">
        {text.step(n)}
      </span>
      <span className="font-game text-2xl font-black uppercase leading-tight">{title}</span>
    </h3>
  );
}
