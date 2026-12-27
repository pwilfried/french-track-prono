import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { Check } from "@/components/game/icons";
import type { Outfit } from "@/domain/outfit";
import { suspensionProgress, type Sanction, type SuspensionProgress } from "@/domain/sanction";
import { cn } from "@/lib/utils";

import { RefereeCard, SanctionReason } from "./referee-card";

const text = messages.sanctions;

/** Beyond this many days, the lanes would be too thin to read: one stretch without lines. */
const MAX_LANES = 7;

/** The days run on the track, up to the finish line. */
function Track({ progress }: { progress: SuspensionProgress }) {
  const { day, days, daysLeft } = progress;
  return (
    <div>
      <div
        role="img"
        aria-label={text.day(day, days)}
        className="flex h-[26px] overflow-hidden rounded-md bg-game-inset"
      >
        {days <= MAX_LANES ? (
          Array.from({ length: days }, (_, i) => (
            <span
              key={i}
              data-lane
              className={cn(
                "flex-1 border-r-2",
                i < day ? "border-game-lane bg-game-tartan" : "border-game-edge-strong",
              )}
            />
          ))
        ) : (
          <span className="flex-1">
            <span
              className="block h-full bg-game-tartan"
              style={{ width: `${(day * 100) / days}%` }}
            />
          </span>
        )}
        <span className="w-4 bg-[repeating-conic-gradient(white_0_25%,var(--game-finish)_0_50%)] bg-[length:8px_8px]" />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-sm text-game-ink-soft">
        <span aria-hidden="true">{text.day(day, days)}</span>
        <span>{text.backIn(daysLeft)}</span>
      </p>
    </div>
  );
}

function Effect({ allowed, children }: { allowed: boolean; children: string }) {
  return (
    <li className="flex gap-2.5">
      {allowed ? (
        <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-game-win-text" />
      ) : (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-game-alert-text"
        >
          <path
            d="M6 6l12 12M18 6L6 18"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.6}
            strokeLinecap="round"
          />
        </svg>
      )}
      <span>{children}</span>
    </li>
  );
}

/**
 * The red card on the home page of a suspended player (#2387, boards/2380 screens 2 and 4), in
 * place of what to play: until when, how far, why, what stops and what stays, who to write to.
 */
export function SuspensionCard({
  sanction,
  outfit,
  now,
}: {
  sanction: Pick<Sanction, "reason" | "startsAt" | "endsAt">;
  outfit: Outfit;
  now: Date;
}) {
  const progress = suspensionProgress(sanction, now);
  const effects = progress ? text.effects.forDays : text.effects.forGood;
  return (
    <section
      aria-labelledby="suspension-title"
      className="flex flex-col gap-4 rounded-[18px] bg-game-card p-4 text-[15px] text-game-ink ring-1 ring-game-edge"
    >
      <div className="flex items-center gap-3">
        <RefereeCard color="red" outfit={outfit} />
        <div className="min-w-0 flex-1">
          <h1
            id="suspension-title"
            className="font-game text-[32px] leading-[0.94] font-black uppercase"
          >
            {progress ? text.suspendedFor(progress.days) : text.suspendedForGood}
          </h1>
          <p className="mt-2 font-semibold">
            {sanction.endsAt ? text.until(sanction.endsAt) : text.noEnd}
          </p>
        </div>
      </div>
      {progress && <Track progress={progress} />}
      <SanctionReason reason={sanction.reason} />
      <ul className="flex flex-col gap-3">
        <Effect allowed={false}>{effects.stops}</Effect>
        {effects.stays.map((line) => (
          <Effect key={line} allowed>
            {line}
          </Effect>
        ))}
      </ul>
      <div className="flex flex-col gap-1.5">
        <p className="mb-1 text-sm text-game-ink-soft">{text.mistake}</p>
        <a href={text.contactHref} className={GAME_OUTLINE_BUTTON}>
          {text.contact}
        </a>
        {!progress && (
          <Link
            href="/profil/supprimer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-bold text-game-alert-text focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
          >
            {text.deleteAccount}
          </Link>
        )}
      </div>
    </section>
  );
}
