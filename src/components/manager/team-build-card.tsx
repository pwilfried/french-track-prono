import { messages } from "@/app/messages.fr";
import type { TeamBuild } from "@/domain/manager-build";
import { cn } from "@/lib/utils";
import { Check, Circle } from "@/components/game/icons";

import { familyWords } from "./family-gap";

const text = messages.catalogue.build;

/**
 * The sentence under the families: what is missing and what the credits left allow (#1037); also
 * why a player cannot close their mercato yet (#1166).
 */
export function buildSentence(build: TeamBuild, left: number): string {
  const gaps = build.families.filter((f) => !f.done).map((f) => familyWords(f).chip);
  return text.missing(gaps, left, build.missing, build.perMissing);
}

/** « F 1/1, H 0/1 »: each sex against its minimum, what is reached in green (#1168). */
export function SexCounts({ sexes }: { sexes: ReturnType<typeof familyWords>["sexes"] }) {
  return (
    <span aria-hidden="true" className="flex flex-wrap gap-x-1.5 tabular-nums">
      {sexes.map((s) => (
        <span key={s.sex} className={s.done ? "text-game-win-text" : "text-game-alert-text"}>
          {s.done ? <Check className="inline" /> : <Circle className="inline" />}&nbsp;{s.label}
        </span>
      ))}
    </span>
  );
}

/**
 * « Mon équipe en construction » (#1037): the count and its bar, each family ticked or to
 * complete with its figure, and one sentence on what is missing.
 */
export function TeamBuildCard({ build, left }: { build: TeamBuild; left: number }) {
  const share = build.target === 0 ? 100 : Math.min(100, (build.count / build.target) * 100);
  return (
    <section
      aria-labelledby="team-build"
      className="flex flex-col gap-3 rounded-card bg-game-card p-4 text-game-ink ring-1 ring-game-line"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="team-build" className="font-game text-xl leading-none font-black uppercase">
          {text.title}
        </h2>
        <p className="font-game text-sm font-bold tabular-nums">
          {text.count(build.count, build.target)}
        </p>
      </div>
      {build.bidding > 0 && (
        <p className="-mt-2 text-xs font-semibold text-game-ink-soft">
          {text.withBids(build.bidding)}
        </p>
      )}
      <div
        role="progressbar"
        aria-label={text.progress(build.count, build.target)}
        aria-valuemin={0}
        aria-valuemax={build.target}
        aria-valuenow={Math.min(build.count, build.target)}
        className="h-2 overflow-hidden rounded-full bg-game-tile"
      >
        <div className="h-full rounded-full bg-game-gold" style={{ width: `${share}%` }} />
      </div>
      <ul className="grid grid-cols-2 gap-2">
        {build.families.map((f) => {
          const words = familyWords(f);
          return (
            <li
              key={f.family}
              aria-label={words.spoken}
              className={cn(
                "flex min-h-11 flex-col justify-center gap-0.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold",
                f.done ? "bg-game-win/20 text-game-ink" : "bg-game-tile",
              )}
            >
              <span className="flex items-baseline gap-2">
                <span aria-hidden="true" className="font-bold">
                  {f.done ? <Check /> : <Circle />}
                </span>
                <span className="min-w-0 flex-1 break-words">{words.name}</span>
                <span aria-hidden="true" className="font-game tabular-nums">
                  {words.total}
                </span>
              </span>
              <SexCounts sexes={words.sexes} />
              {f.bidding > 0 && (
                <span className="font-normal text-game-ink-soft">{text.withBids(f.bidding)}</span>
              )}
            </li>
          );
        })}
      </ul>
      {build.overBudget && (
        <p role="alert" className="break-words text-sm font-semibold text-game-alert-text">
          {text.overBudget}
        </p>
      )}
      <p className="break-words text-sm text-game-ink-soft">{buildSentence(build, left)}</p>
    </section>
  );
}
