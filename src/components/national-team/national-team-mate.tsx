import { messages } from "@/app/messages.fr";
import type { ComparedTeams } from "@/application/national-team-ranking";
import type { PickableAthlete } from "@/domain/national-team-picks";

import { AthleteLines } from "./athlete-lines";
import { TeamTrack } from "./team-track";

const text = messages.nationalTeam.mate;

const lineOf = ({ athleteId, name, disciplines: [event] }: PickableAthlete) => ({
  athleteId,
  name,
  family: event?.family,
  end: event?.name,
});

/**
 * The team of a league mate (#2344, boards/2098 overview 4): their athletes, those the player also
 * picked first, then what sets the two teams apart. Without a team of their own, the player only
 * reads the other one.
 */
export function NationalTeamMate({ common, theirs, mine }: ComparedTeams) {
  const played = common.length + mine.length > 0;
  const picks = [...common, ...theirs];
  return (
    <>
      <TeamTrack picks={picks} size={picks.length} label={text.team}>
        <div className="px-1 pt-4 pb-3">
          <h2 className="font-game text-[44px] leading-none font-black uppercase">
            {played
              ? text.common(common.length)
              : messages.nationalTeam.athletesCount(picks.length)}
          </h2>
          <p className="mt-1 font-semibold">
            {played
              ? text.apart(Math.max(theirs.length, mine.length))
              : messages.nationalTeam.notPlayed}
          </p>
        </div>
      </TeamTrack>
      {theirs.length > 0 && (
        <AthleteLines
          title={text.theirs(theirs.length, common.length)}
          athletes={theirs.map(lineOf)}
        />
      )}
      {mine.length > 0 && (
        <AthleteLines title={text.mine(mine.length, common.length)} athletes={mine.map(lineOf)} />
      )}
    </>
  );
}
