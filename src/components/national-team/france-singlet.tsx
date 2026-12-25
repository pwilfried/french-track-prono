const OUTLINE =
  "M16 4c0 7-2 12-8 15 2 5 2 9 2 14v27h40V33c0-5 0-9 2-14-6-3-8-8-8-15h-6c0 6-3 10-8 10s-8-4-8-10z";

/**
 * A blue, white and red singlet, or the dashed outline of a free place (boards/2098). Unlike
 * `Singlet`, no bib nor kit of a country: everyone here runs for France. Decorative.
 * `gold`: a gold edge, for a rare pick; `shaded`: an empty one darkened, for who is not selected.
 */
export function FranceSinglet({
  empty = false,
  gold = false,
  shaded = false,
  size = 48,
}: {
  empty?: boolean;
  gold?: boolean;
  shaded?: boolean;
  size?: number;
}) {
  const outline = { d: OUTLINE, fill: "none", strokeLinejoin: "round" } as const;
  return (
    <svg
      viewBox="0 0 60 64"
      width={size}
      height={Math.round((size * 64) / 60)}
      aria-hidden="true"
      data-empty={empty}
      className="block shrink-0"
    >
      {empty ? (
        <path
          {...outline}
          fill={shaded ? "rgb(5 31 69 / 0.28)" : "none"}
          stroke="rgb(255 255 255 / 0.8)"
          strokeWidth={2}
          strokeDasharray="4 4"
        />
      ) : (
        <>
          <path d={OUTLINE} fill="#FFFFFF" />
          <path d="M16 4c0 7-2 12-8 15 2 5 2 9 2 14v27h14V13c-1.5-2-2-5.5-2-9z" fill="#084595" />
          <path d="M44 4c0 7 2 12 8 15-2 5-2 9-2 14v27H36V13c1.5-2 2-5.5 2-9z" fill="#E03020" />
          <path {...outline} stroke={gold ? "#FFC857" : "#FFFFFF"} strokeWidth={gold ? 5 : 2.5} />
        </>
      )}
    </svg>
  );
}
