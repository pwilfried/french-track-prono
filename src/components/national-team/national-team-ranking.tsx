import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { NationalTeamRankingPage } from "@/application/national-team-ranking";
import { ChampionshipRankingList } from "@/components/championship/championship-ranking";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";

import { LeagueMenu } from "./league-menu";

const text = messages.nationalTeam.ranking;

/**
 * The ranking of « Ma sélection » (#2344, boards/2098 overviews 9 and 10): every player, or a league,
 * whose lines open the team of a member. A long list is cut, then « Voir plus » (`?voir=`).
 */
export function NationalTeamRankingView({
  leagues,
  league,
  ranking,
  more,
  path,
}: NationalTeamRankingPage & {
  /** This page. */
  path: string;
}) {
  const moreQuery = new URLSearchParams({
    ...(league ? { ligue: league.leagueId } : {}),
    voir: String(more),
  });
  return (
    <>
      {leagues.length > 0 && (
        <LeagueMenu leagues={leagues} selected={league?.leagueId ?? null} path={path} />
      )}
      {ranking.players === 0 ? (
        <p className="rounded-2xl bg-game-card p-4 ring-1 ring-game-edge">
          {league ? text.emptyLeague : text.empty}
        </p>
      ) : (
        <>
          {league && ranking.lines.some((l) => !l.isMe) && (
            <p className="text-sm text-game-ink-soft">{text.open}</p>
          )}
          <ChampionshipRankingList
            lines={ranking.lines}
            label={text.label}
            hrefOf={
              league
                ? ({ playerId }) => playerId && `${path}/${league.leagueId}/${playerId}`
                : undefined
            }
          />
          {more !== null && (
            <Link href={`${path}?${moreQuery}`} scroll={false} className={GAME_OUTLINE_BUTTON}>
              {messages.nationalTeam.more}
            </Link>
          )}
        </>
      )}
    </>
  );
}
