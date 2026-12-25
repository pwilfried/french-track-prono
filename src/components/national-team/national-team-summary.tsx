import { messages } from "@/app/messages.fr";
import type { NationalTeamRanking, NationalTeamState } from "@/application/national-team";
import type { getNationalTeamPodium } from "@/application/national-team-ranking";
import { RankingSection } from "@/components/championship/ranking-section";
import { placeOf, ScoreBand } from "@/components/championship/score-band";
import { ShareLink } from "@/components/championship/share-link";
import { announcementResult } from "@/domain/national-selection";
import { finalsSummary, type FinalsAthlete } from "@/domain/national-team-finals";

import { AthleteLines } from "./athlete-lines";
import { FranceSinglet } from "./france-singlet";

const text = messages.nationalTeam.summary;

/** The first players and the league the summary names; null when they cannot be read. */
export type NationalTeamPodium = Awaited<
  ReturnType<ReturnType<typeof getNationalTeamPodium>["execute"]>
> | null;

/** The most segments of the bar: a point each until then. */
const SEGMENTS = 40;

/** « Tes 15 ont rapporté 22 points sur les 31 de la France. », with its bar. */
function FranceShare({
  picked,
  mine,
  france,
  over,
}: {
  picked: number;
  mine: number;
  france: number;
  over: boolean;
}) {
  const segments = Math.min(france, SEGMENTS);
  // Neither empty with a point, nor full with one missing.
  const filled =
    mine === 0 || mine === france
      ? (segments * mine) / Math.max(france, 1)
      : Math.min(Math.max(Math.round((segments * mine) / france), 1), segments - 1);
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-game-card p-4 ring-1 ring-game-edge">
      <p className="font-bold">
        {france === 0 ? text.noPoints(over) : text.share(picked, mine, france)}
      </p>
      {france > 0 && (
        <div aria-hidden="true" className="flex h-8 gap-0.5">
          {Array.from({ length: segments }, (_, i) => (
            <span
              key={i}
              data-filled={i < filled}
              className={
                i < filled ? "flex-1 rounded-sm bg-game-tab" : "flex-1 rounded-sm bg-game-edge"
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

const lineOf = ({ athleteId, name, family, places, points }: FinalsAthlete) => ({
  athleteId,
  name,
  family,
  detail: text.places(places),
  end: points,
});

/** The ranking under a game page: the first three, the player, and the way to the whole of it. */
export function NationalTeamRankingSection({
  ranking,
  over,
  path,
}: {
  ranking: NationalTeamRanking | null;
  over: boolean;
  path: string;
}) {
  return (
    <RankingSection
      ranking={ranking}
      final={over}
      label={messages.nationalTeam.ranking.label}
      href={`${path}/classement`}
      always
    />
  );
}

/**
 * « Ma sélection » from the first French finalist on (#2344, boards/2098 overview 6): the points and
 * the place, the player's share of the points of France, who gave them, the points forgotten, then
 * the ranking. Provisional until the championship is over.
 */
export function NationalTeamSummary({
  team,
  podium,
  path,
  competition,
}: {
  /** At least one pick. */
  team: NationalTeamState;
  podium: NationalTeamPodium;
  /** The page of this game. */
  path: string;
  competition: string;
}) {
  const { picks, announcement, over } = team;
  const { france, mine, scored, forgotten } = finalsSummary(team.finalPoints, picks, team.finals);
  const announced = announcementResult(picks, announcement?.selected ?? []);
  const total = announced.points + mine;
  const me = podium?.ranking.lines.find((l) => l.isMe);
  const place = placeOf(me, podium?.ranking.players ?? 0);
  const league = podium?.league;
  return (
    <>
      <ScoreBand
        me={me}
        score={text.total(total)}
        place={place && text.place(place, league ? text.inLeague(league.rank, league.name) : null)}
      />
      <FranceShare picked={picks.length} mine={mine} france={france} over={over} />
      {(scored.length > 0 || announcement) && (
        <AthleteLines
          title={text.yours}
          athletes={scored.map(lineOf)}
          gained
          last={
            announcement
              ? {
                  drawing: (
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-game-tartan">
                      <FranceSinglet size={26} />
                    </span>
                  ),
                  name: text.announcement,
                  detail: text.selected(announced.going, announced.rare),
                  end: announced.points,
                }
              : undefined
          }
        />
      )}
      {forgotten.length > 0 && (
        <AthleteLines title={text.forgotten(france - mine)} athletes={forgotten.map(lineOf)} />
      )}
      <NationalTeamRankingSection ranking={podium && podium.ranking} over={over} path={path} />
      <ShareLink
        title={messages.nationalTeam.title}
        path={path}
        line={text.shareText(competition, total)}
        label={text.shareResult}
      />
    </>
  );
}
