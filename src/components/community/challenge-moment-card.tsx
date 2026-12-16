import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { ChallengeMoment } from "@/domain/frenchtrack";

import { COMMUNITY_CARD, TileIcon, ChallengeGlyph } from "./community-tile";

const text = messages.challenge;

/**
 * The « Battez FrenchTrack » moment of the community block (#877), once a challenge is computed:
 * the event, the share of players who beat FrenchTrack and my verdict. The whole card leads to
 * the event. On the game direction (#1727): a line picto, a verdict in green.
 */
export function ChallengeMomentCard({ moment }: { moment: ChallengeMoment }) {
  const event = messages.events.name(moment.discipline, moment.gender);
  return (
    <Link
      href={`/epreuves/${moment.slug}`}
      className={`${COMMUNITY_CARD} flex items-start gap-3 hover:bg-game-tile focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none`}
    >
      <TileIcon>
        <ChallengeGlyph />
      </TileIcon>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-bold text-game-ink-soft">{text.title}</span>
        <span className="font-bold leading-tight break-words text-game-ink">{event}</span>
        <span className="text-sm break-words text-game-ink">
          {text.beaten(moment.beaten.percent)}
        </span>
        <span className="text-sm font-bold break-words text-game-win-text">
          {text.verdict[moment.verdict]}
        </span>
      </span>
    </Link>
  );
}
