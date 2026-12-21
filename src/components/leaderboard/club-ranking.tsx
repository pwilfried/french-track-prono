import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { MIN_CLUB_PLAYERS, type RankedClub } from "@/domain/club-ranking";

import { ClubList } from "./club-list";
import type { ClubLine, ClubMember } from "./club-row";
import { decimal } from "./decimal";

const text = messages.clubRanking;

/** « Ton club » (#1132): its rank and average, and what the player brings to it. */
export function MyClubCard({
  clubs,
  myClub,
  meId,
  minPlayers = MIN_CLUB_PLAYERS,
}: {
  clubs: RankedClub<ClubMember>[];
  myClub: { id: string; name: string } | null;
  meId?: string;
  minPlayers?: number;
}) {
  const mine = myClub ? clubs.find((c) => c.clubId === myClub.id) : undefined;
  const brings = mine?.members.find((m) => m.userId === meId)?.points;
  return (
    <section
      aria-label={text.myClubTitle}
      className="flex flex-col gap-2 rounded-card bg-game-card p-4 text-game-ink ring-1 ring-game-line"
    >
      <h2 className="text-sm font-bold text-game-ink-soft">{text.myClubTitle}</h2>
      {mine ? (
        <>
          <p className="font-game text-xl font-black leading-tight [overflow-wrap:anywhere]">
            {mine.name}
          </p>
          <div className="flex flex-wrap gap-2 text-sm font-bold">
            <p className="min-h-11 min-w-0 flex-1 basis-28 rounded-xl bg-game-nav px-3 py-2">
              {text.myClubRank(mine.rank, clubs.length)}
            </p>
            <p className="min-h-11 min-w-0 flex-1 basis-28 rounded-xl bg-game-nav px-3 py-2">
              {text.average(decimal(mine.average))}
            </p>
          </div>
          {brings !== undefined && <p className="text-sm font-semibold">{text.brings(brings)}</p>}
        </>
      ) : myClub ? (
        <p className="text-sm [overflow-wrap:anywhere]">
          {text.notRanked(myClub.name, minPlayers)}
        </p>
      ) : (
        <Link
          href="/profil/modifier"
          className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
        >
          {text.addClub}
        </Link>
      )}
    </section>
  );
}

/** A club field by field, players without their id: nothing else reaches the browser (#1544). */
function clubLine(club: RankedClub<ClubMember>, meId: string | undefined): ClubLine {
  return {
    rank: club.rank,
    name: club.name,
    players: club.players,
    average: club.average,
    members: club.members.map((m) => ({
      pseudo: m.pseudo,
      points: m.points,
      me: meId !== undefined && m.userId === meId,
    })),
  };
}

/**
 * The club ranking of the rankings tab (#386, #1132): « Ton club » for a signed-in player, then
 * every ranked club, each unfolding its players, and the rule under the list.
 */
export function ClubRanking({
  clubs,
  myClub,
  meId,
  minPlayers = MIN_CLUB_PLAYERS,
}: {
  clubs: RankedClub<ClubMember>[];
  /** The player's validated club, or null; absent for a visitor: no « Ton club » card. */
  myClub?: { id: string; name: string } | null;
  meId?: string;
  /** The minimum of players to be ranked, set by the admin (#1321). */
  minPlayers?: number;
}) {
  return (
    <section aria-label={text.title} className="flex flex-col gap-3">
      {myClub !== undefined && (
        <MyClubCard clubs={clubs} myClub={myClub} meId={meId} minPlayers={minPlayers} />
      )}
      {clubs.length === 0 ? (
        <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">{text.empty}</p>
      ) : (
        <ClubList
          lines={clubs.map((club) => ({
            key: club.clubId,
            club: clubLine(club, meId),
            mine: club.clubId === myClub?.id,
          }))}
        />
      )}
      <p className="text-xs text-muted-foreground">{text.rule(minPlayers)}</p>
    </section>
  );
}
