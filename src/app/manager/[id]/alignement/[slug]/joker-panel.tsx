"use client";

import type { MyLineup } from "@/application/manager-lineup";
import type { MyManagerJokers } from "@/application/manager-jokers";
import { MatchdayJokers, type JokerAthlete } from "@/components/manager/manager-jokers";
import type { JokerValues } from "@/domain/joker-values";
import { managerFamilyOf } from "@/domain/manager-rules";

import { coachManagerLineupAction, playManagerJokerAction } from "../../../joker-actions";
import { PlayFieldset } from "@/components/sanctions/suspension";

/**
 * « Ta carte de la journée » under the match sheet (#1091, #1121), wired to the database: the starters of
 * the sheet saved, the athletes of the team off it, the opponent's team for the false start.
 */
export function JokerPanel({
  leagueId,
  competitionId,
  slug,
  lineup,
  jokers,
  values,
}: {
  leagueId: string;
  competitionId: string;
  slug: string;
  lineup: Pick<MyLineup, "athletes" | "places" | "placed" | "plan" | "status">;
  jokers: MyManagerJokers;
  /** The joker values of the competition (#2377). */
  values: JokerValues;
}) {
  const families = [...new Set(lineup.places)];
  const team: JokerAthlete[] = lineup.athletes.map((a) => ({
    athleteId: a.athleteId,
    name: a.name,
    family: managerFamilyOf(a.family, families),
  }));
  const starterIds = new Set(lineup.placed.filter((id): id is string => id !== null));
  const onSheet = new Set([...starterIds, ...lineup.plan.bench]);
  const names = Object.fromEntries([
    ...team.map((a) => [a.athleteId, a.name] as const),
    ...(jokers.duel?.opponentTeam ?? []).map((a) => [a.athleteId, a.name] as const),
  ]);
  const matchday = { leagueId, competitionId, slug };
  const { opponent } = jokers;
  return (
    <PlayFieldset>
      <MatchdayJokers
        values={values}
        families={families}
        duel={jokers.duel}
        locked={lineup.status === "locked"}
        hand={jokers.hand}
        mine={jokers.mine}
        opponent={
          opponent && {
            kind: opponent.kind,
            // The false start aims at one of the player's athletes, « Record perso » at a starter of
            // the opponent's team; the other targets stay unnamed.
            athleteName:
              (opponent.kind === "false_start" || opponent.kind === "personal_best") &&
              opponent.athleteId
                ? (names[opponent.athleteId] ?? null)
                : null,
          }
        }
        starters={team.filter((a) => starterIds.has(a.athleteId))}
        records={jokers.records.map((r) => ({
          athleteId: r.athleteId,
          record: r.record && { value: r.record.value, unit: r.record.unit },
        }))}
        offSheet={team.filter((a) => !onSheet.has(a.athleteId))}
        opponentTeam={jokers.duel?.opponentTeam ?? []}
        names={names}
        scouted={jokers.scouted}
        teamHref={`/manager/${leagueId}/equipe`}
        play={(kind, athleteId) => playManagerJokerAction({ ...matchday, kind, athleteId })}
        coach={(outId, inId) => coachManagerLineupAction({ ...matchday, outId, inId })}
      />
    </PlayFieldset>
  );
}
