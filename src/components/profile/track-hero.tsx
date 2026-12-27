import { figureOf } from "@/components/game/figure-outfit";
import { PlayerFigure } from "@/components/game/player-figure";
import type { Outfit } from "@/domain/outfit";

// The crowd: rows of dots, drawn once, the same on the server and in the browser.
const CROWD_COLORS = ["#7E93B8", "#2A5A9E", "#1D4A8A", "#B9774A", "#3A679F"];
const CROWD = [77, 92, 107].flatMap((y, row) =>
  Array.from({ length: 26 }, (_, i) => ({
    x: 5 + i * 15 + ((i * 7 + row * 5) % 5),
    y: y + ((i * 3 + row) % 3),
    fill: CROWD_COLORS[(i * 3 + row * 2 + (i % 4)) % CROWD_COLORS.length],
  })),
);
/** Where each lane line starts, on the far side of the track; they spread towards the viewer. */
const LANES = [34, 80, 126, 172, 218, 264, 310, 356];

/**
 * The top of the profile (#2582, mockup boards/2580/Main): the player's bust on the track, in front
 * of the stands, the same at night and by day. The title and the settings link sit on the sky.
 */
export function TrackHero({
  outfit,
  title,
  action,
}: {
  outfit: Outfit;
  title: string;
  /** The round link at the top right. */
  action: React.ReactNode;
}) {
  return (
    <div className="relative h-[316px] overflow-hidden bg-game-night text-white sm:rounded-t-[20px]">
      <svg
        aria-hidden="true"
        viewBox="0 14 390 316"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 size-full"
      >
        {CROWD.map(({ x, y, fill }) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3.4" fill={fill} />
        ))}
        <rect y="118" width="390" height="22" fill="var(--game-bib-blue)" />
        <rect y="140" width="390" height="10" fill="var(--game-win)" />
        <rect y="150" width="390" height="180" fill="var(--game-tartan)" />
        {LANES.map((x) => (
          <path
            key={x}
            d={`M${x} 150 L${(x - 195) * 4.5 + 195} 330`}
            stroke="var(--game-lane)"
            strokeWidth="3"
          />
        ))}
      </svg>
      <div className="relative flex items-center justify-between gap-3 px-4 pt-3">
        <h1 className="font-game text-3xl leading-none font-black uppercase">{title}</h1>
        {action}
      </div>
      <div className="absolute inset-x-0 bottom-4 flex justify-center">
        <PlayerFigure outfit={figureOf(outfit)} size={204} />
      </div>
    </div>
  );
}
