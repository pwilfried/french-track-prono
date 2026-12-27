import { messages } from "@/app/messages.fr";
import type { ChampionshipRankedLine } from "@/application/championship-ranking";
import { Bib } from "@/components/game/bib";

/** The player's points on the track, with their bib and place once ranked (#2341, #2344). */
export function ScoreBand({
  me,
  score,
  place,
}: {
  me: ChampionshipRankedLine | undefined;
  score: string;
  place: string | null;
}) {
  return (
    <div className="-mx-4 flex items-center gap-4 border-y-[6px] border-double border-white/55 bg-game-tartan px-4 py-5 text-white">
      {me && <Bib number={String(me.outfit.number)} band={me.outfit.color} size="lg" />}
      <div className="min-w-0">
        <p className="font-game text-[40px] leading-none font-black max-[374px]:text-[32px]">
          {score}
        </p>
        {place && <p className="mt-1 font-semibold [overflow-wrap:anywhere]">{place}</p>}
      </div>
    </div>
  );
}

/** « 9e sur 940 joueurs »; null for a player who is not ranked. */
export const placeOf = (me: ChampionshipRankedLine | undefined, players: number) =>
  me ? messages.championship.place(me.rank, players) : null;
