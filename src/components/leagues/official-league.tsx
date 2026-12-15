import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";

const text = messages.leagues;

/**
 * The official league, « Ligue FrenchTrack » (#553, #1616), while the player is not in it: a night
 * card ringed with gold above the public leagues, with the FrenchTrack logo (not the hare). The
 * join form comes as children.
 */
export function OfficialLeague({
  name,
  memberCount,
  children,
}: {
  name: string;
  memberCount: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="official-league"
      className="game-night flex flex-col gap-3 rounded-[20px] bg-game-nav p-4 text-game-ink ring-2 ring-game-gold"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-[52px] shrink-0 items-center justify-center rounded-xl bg-game-night"
        >
          {/* Outlined logo: white letters on the night square. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/frenchtrack-dark.png"
            alt=""
            width={274}
            height={318}
            className="h-10 w-auto"
          />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="self-start rounded-full bg-game-gold px-2 py-0.5 text-xs font-extrabold text-game-night">
            {text.officialBadge}
          </span>
          <h2
            id="official-league"
            className="font-game text-[26px] leading-none font-black break-words uppercase"
          >
            {name}
          </h2>
        </div>
      </div>
      <p className="text-sm leading-snug text-game-ink-soft">{text.officialPitch}</p>
      <div className="flex items-center gap-3">
        <span className="text-[13px] text-game-ink-soft">
          <b className="font-game text-xl font-black text-game-ink">{memberCount}</b>{" "}
          {text.playersWord(memberCount)}
        </span>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </section>
  );
}
