import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { MyNationalTeam } from "@/application/national-team";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { teamStanding } from "@/domain/national-team-picks";

import { TeamCount, TeamTrack } from "./team-track";

const text = messages.nationalTeam;

/** The player's team after the lock (#2098): read, no longer changed, even incomplete. */
export function NationalTeamLocked({ team, back }: { team: MyNationalTeam; back: string }) {
  if (team.picks.length === 0) {
    return (
      <>
        <p>{text.notPlayed}</p>
        <Link href={back} className={GAME_OUTLINE_BUTTON}>
          {text.seeCompetition}
        </Link>
      </>
    );
  }
  const standing = teamStanding(team, team.picks);
  return (
    <>
      <TeamTrack picks={team.picks} size={team.teamSize} />
      <div className="flex flex-col gap-1">
        <TeamCount standing={standing} size={team.teamSize} />
        <p className="text-sm">{text.lockedStanding(standing.left)}</p>
      </div>
    </>
  );
}
