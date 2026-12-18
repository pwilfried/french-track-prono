import type { Reaction } from "@/domain/reveal";

/**
 * The six reactions « La tribune » (#1728), drawn with a line like the stadium icons: a moment
 * of a meeting a fan recognises, the word under it (in the component that shows it) for everyone
 * else. Original drawings on a 24 grid, in the current colour; `fill` is what is painted solid.
 */
const DRAWINGS: Record<Reaction, { line: string; fill?: string }> = {
  // The jumper's raised hand that gets the stadium clapping, with the beat around it.
  clap: {
    line: "M7.5 12.5V7a1.25 1.25 0 0 1 2.5 0v4.5M10 11V5a1.25 1.25 0 0 1 2.5 0v6M12.5 11V6a1.25 1.25 0 0 1 2.5 0v5.5M15 11.5V8.5a1.25 1.25 0 0 1 2.5 0V14a6.5 6.5 0 0 1-6.5 6.5h-.4a5 5 0 0 1-3.9-1.9l-2.6-3.3a1.3 1.3 0 0 1 2-1.7l1.4 1.4M19.5 4.5l1.3-1.3M20.5 8l1.7-.3M17.5 2.5l.3-1.3",
  },
  // The starter's card on its handle, half of it painted.
  false_start: {
    line: "M6.5 3.5h11v8h-11zM9.5 11.5v9M7 20.5h5",
    fill: "M6.5 3.5h11l-11 8z",
  },
  // The finish line, a torso leaning over it, and the time frozen beside it.
  photo_finish: {
    line: "M13 2.5v19M3 21.5h18M3.5 13c2.2 0 3.8-1.4 5-3.5l1.8 2.8H13M16 6h4.5M16 9.5h3",
    fill: "M8.5 4.6a1.8 1.8 0 1 1 0 3.6a1.8 1.8 0 1 1 0-3.6z",
  },
  // The stopwatch of the record, its hand pointing at the time.
  record: {
    line: "M12 21.5a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9.5 2h5M12 2v3.5M12 13.5l3.5-3.5M19.5 4.5l1.5-1.5M3 6.5l1.5 1",
    fill: "M12 12a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
  },
  // A hurdle standing on its feet, its bar falling off.
  hurdle_down: {
    line: "M5 21.5V13M19 21.5V13M2.5 21.5h5M16.5 21.5h5M5 15h14M4 8.5l15.5 3M8 4.5l1 1.8M13 4l.6 2",
    fill: "M4 8.5l15.5 3-.6 2.6L3.4 11z",
  },
  // The chequered square of the finish.
  on_the_line: {
    line: "M4 4h16v16H4z",
    fill: "M4 4h4v4H4zM12 4h4v4h-4zM8 8h4v4H8zM16 8h4v4h-4zM4 12h4v4H4zM12 12h4v4h-4zM8 16h4v4H8zM16 16h4v4h-4z",
  },
};

/** One reaction drawn, decorative: the button or the list item next to it carries its name. */
export function ReactionPicto({
  reaction,
  size = 24,
  className,
}: {
  reaction: Reaction;
  size?: number;
  className?: string;
}) {
  const { line, fill } = DRAWINGS[reaction];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-reaction={reaction}
      className={className}
    >
      <path d={line} />
      {fill && <path d={fill} fill="currentColor" stroke="none" />}
    </svg>
  );
}
