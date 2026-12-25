"use client";

import { messages } from "@/app/messages.fr";
import type { MyNationalTeam } from "@/application/national-team";
import { ShareLink } from "@/components/championship/share-link";
import { teamStanding, type PickableAthlete } from "@/domain/national-team-picks";

import { AthletePicker } from "./athlete-picker";
import { TeamCount, TeamTrack } from "./team-track";
import { useSavedPicks, type SavePick } from "./use-saved-picks";

const text = messages.nationalTeam;

/** « Comment on marque des points »: the rules the admin set for this championship. */
function ScoringRules({ rules }: { rules: MyNationalTeam }) {
  const lines: [string, string | number][] = [
    ...(rules.selectionPoints > 0
      ? [[text.rules.selected, rules.selectionPoints] as [string, number]]
      : []),
    ...(rules.rareBonus > 0
      ? [
          [
            text.rules.rare(rules.rareBelowPercent, rules.rareMinPlayers),
            text.rules.bonus(rules.rareBonus),
          ] as [string, string],
        ]
      : []),
    ...(Math.max(...rules.finalPoints) > 0
      ? [
          [
            text.rules.final,
            text.rules.finalPoints(rules.finalPoints[0]!, rules.finalPoints.at(-1)!),
          ] as [string, string],
        ]
      : []),
  ];
  return (
    <details className="group rounded-2xl bg-game-card px-3.5 ring-1 ring-game-edge">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden">
        {text.rules.title}
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        >
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth={2} />
        </svg>
      </summary>
      <dl className="flex flex-col gap-2 pb-3.5 text-sm">
        {lines.map(([rule, points]) => (
          <div key={rule} className="flex items-baseline justify-between gap-3">
            <dt>{rule}</dt>
            <dd className="shrink-0 font-game text-xl leading-none font-black">{points}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/**
 * A player picks their French team (#2098, boards/2098 overviews 2 and 3): the singlets on the
 * track, what is still missing, then the athletes. Each pick is saved as it is made; after the
 * lock, see `NationalTeamLocked`.
 */
export function NationalTeamPlay({
  team,
  athletes,
  path,
  competition,
  save,
}: {
  team: MyNationalTeam;
  /** Everyone a player can pick, by event. */
  athletes: PickableAthlete[];
  /** This page, to share. */
  path: string;
  competition: string;
  save: SavePick;
}) {
  const { picks, saving, error, change } = useSavedPicks({
    initial: team.picks,
    save,
    failed: messages.errors.NATIONAL_TEAM_PICK_UNSAVED,
  });
  const standing = teamStanding(team, picks);
  return (
    <>
      <TeamTrack
        picks={picks}
        size={team.teamSize}
        onRemove={(athlete) => change({ athlete, picked: false })}
      />
      {/* Stays on screen over the long list: the player sees each pick count, or refused. */}
      <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-20 -mx-4 -mt-4 flex flex-col gap-1 border-b border-game-edge bg-game-nav px-4 py-3">
        <TeamCount standing={standing} size={team.teamSize} />
        <p role="status" className="text-sm">
          {saving
            ? text.saving
            : text.standing(standing.left, standing.missingWomen, standing.missingMen)}
        </p>
        {error && (
          <p role="alert" className="text-sm font-semibold text-game-alert-text">
            {error}
          </p>
        )}
      </div>
      {standing.left === 0 && (
        <ShareLink
          path={path}
          title={text.title}
          line={text.shareText(competition)}
          label={text.share}
          primary
        />
      )}
      <ScoringRules rules={team} />
      <AthletePicker athletes={athletes} picks={picks} closed={standing.closed} onChange={change} />
    </>
  );
}
