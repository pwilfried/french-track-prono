import type { Animal } from "@/domain/band";

export const ACCESSORIES = ["none", "headband", "glasses", "laurel"] as const;

export type Accessory = (typeof ACCESSORIES)[number];

/** Where each accessory sits on a head, on the 64 × 64 grid of the drawings (middle at x = 32). */
type Fit = {
  /** Headband: its top edge, then its half width at the top and at the bottom. */
  headband: [y: number, top: number, bottom: number];
  /** Glasses: their top edge and half width. */
  glasses: [y: number, half: number];
  /** Laurel: the four leaves of the left side, from the ear to the forehead. */
  laurel: [x: number, y: number][];
};

// prettier-ignore
const FITS: Record<Animal, Fit> = {
  lievre: { headband: [29.5, 6.5, 12], glasses: [34.8, 11.6], laurel: [[18.3, 36.4], [20.5, 32.8], [23.8, 29.9], [28, 28.1]] },
  guepard: { headband: [25.2, 9.6, 13.9], glasses: [31.8, 11.6], laurel: [[16.4, 32.4], [18.9, 27.9], [22.7, 24.4], [27.4, 22.2]] },
  impala: { headband: [26.2, 6.6, 9.5], glasses: [31.8, 11.1], laurel: [[21.1, 33.4], [22.9, 28.9], [25.5, 25.4], [28.8, 23.2]] },
  kangourou: { headband: [27.2, 8, 11.5], glasses: [32.8, 11.6], laurel: [[19.2, 33.7], [21.3, 29.5], [24.4, 26.2], [28.3, 24.2]] },
  chat: { headband: [25.2, 9.6, 13.9], glasses: [32.8, 11.6], laurel: [[16.4, 32.4], [18.9, 27.9], [22.7, 24.4], [27.4, 22.2]] },
  ours: { headband: [24.2, 9.9, 14.4], glasses: [31.8, 12.1], laurel: [[15.5, 32], [18.1, 27.3], [22.2, 23.6], [27.1, 21.3]] },
  renard: { headband: [25.5, 9.4, 14.6], glasses: [30.8, 12.6], laurel: [[15.5, 32.7], [18.1, 28.5], [22.2, 25.2], [27.1, 23.2]] },
};

const LEFT_ANGLES = [228, 246, 264, 282];
const RIGHT_ANGLES = [258, 276, 294, 312];

/** Keeps the coordinates of a path short. */
const n = (value: number) => Math.round(value * 10) / 10;

function Headband({ fit, color, line }: { fit: Fit["headband"]; color: string; line: string }) {
  const [y, top, bottom] = fit;
  const middle = (top + bottom) / 2;
  return (
    <>
      <path
        d={`M${n(32 - top)} ${y} Q32 ${n(y - 1.6)} ${n(32 + top)} ${y} L${n(32 + bottom)} ${n(y + 4.8)} Q32 ${n(y + 3.2)} ${n(32 - bottom)} ${n(y + 4.8)} Z`}
        fill={color}
        stroke="rgb(5 43 92 / 0.55)"
        strokeWidth={0.7}
      />
      <path
        d={`M${n(32 - middle)} ${n(y + 2.4)} Q32 ${n(y + 0.8)} ${n(32 + middle)} ${n(y + 2.4)}`}
        fill="none"
        stroke={line}
        strokeWidth={1.3}
      />
    </>
  );
}

function Glasses({ fit }: { fit: Fit["glasses"] }) {
  const [y, half] = fit;
  const left = 32 - half;
  const right = 32 + half;
  return (
    <>
      <path
        d={`M${n(left)} ${y} L${n(right)} ${y} L${n(right - 1)} ${n(y + 5.6)} Q${n(right - 5.6)} ${n(y + 8.2)} 34 ${n(y + 4.8)} L32 ${n(y + 2.8)} L30 ${n(y + 4.8)} Q${n(left + 5.6)} ${n(y + 8.2)} ${n(left + 1)} ${n(y + 5.6)} Z`}
        fill="#111214"
      />
      <path
        d={`M${n(left + 2.6)} ${n(y + 1.8)} h4.4 M${n(right - 7.6)} ${n(y + 1.8)} h4.4`}
        stroke="#FFC857"
        strokeWidth={1.3}
        strokeLinecap="round"
      />
    </>
  );
}

function Laurel({ fit }: { fit: Fit["laurel"] }) {
  const leaves = [
    ...fit.map(([x, y], i) => ({ x, y, angle: LEFT_ANGLES[i] })),
    ...[...fit].reverse().map(([x, y], i) => ({ x: n(64 - x), y, angle: RIGHT_ANGLES[i] })),
  ];
  return leaves.map(({ x, y, angle }, i) => (
    <ellipse
      key={angle + " " + x}
      cx={x}
      cy={y}
      rx={4.2}
      ry={2}
      fill={i % 2 === 0 ? "#E9B949" : "#FFC857"}
      stroke="#8A5A00"
      strokeWidth={0.5}
      transform={`rotate(${angle} ${x} ${y})`}
    />
  ));
}

/** What the player wears on the head, drawn over the head of the animal. */
export function FigureAccessory({
  accessory,
  animal,
  color,
  line,
}: {
  accessory: Accessory;
  animal: Animal;
  /** The headband takes the colours of the singlet. */
  color: string;
  line: string;
}) {
  if (accessory === "none") return null;
  const fit = FITS[animal];
  return (
    <g data-accessory={accessory}>
      {accessory === "headband" && <Headband fit={fit.headband} color={color} line={line} />}
      {accessory === "glasses" && <Glasses fit={fit.glasses} />}
      {accessory === "laurel" && <Laurel fit={fit.laurel} />}
    </g>
  );
}
