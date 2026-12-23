import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { Diagram } from "@/domain/discipline-sheet";

const d = messages.disciplineSheet.diagram;

// Colours of the drawings (#1352): the tartan and the gold of the game, a lawn, sand and a mat.
// The panel is always the night blue, in light as in dark mode.
const TARTAN = "var(--game-tartan)";
const LINE = "var(--game-lane)";
const GOLD = "var(--game-gold)";
const GRASS = "#2e6b47";
const SAND = "#e8d5a8";
const MAT = "#3b6bb5";
const WATER = "#6bb6f0";
const ROAD = "#5a6b85";

/**
 * The drawing of an event (#1352, the 18 drawings validated by Prince on 22 Dec 2026): the track,
 * the pit or the circle, with a few words in gold or white; under it, one or two lines that say
 * the numbers. Decorative for a screen reader, which reads the caption.
 */
export function DisciplineDiagram({ diagram, label }: { diagram: Diagram; label: string }) {
  const { drawing, caption, height = 170 } = draw(diagram);
  return (
    <figure className="flex flex-col gap-2 rounded-[18px] bg-game-night p-3 text-white">
      <svg
        viewBox={`0 0 320 ${height}`}
        role="img"
        aria-label={label}
        className="h-auto w-full"
        fontFamily="inherit"
        fontSize={12}
      >
        {drawing}
      </svg>
      <figcaption className="flex flex-col items-center gap-0.5 text-center text-sm text-[#b7c6e0]">
        {caption.map((line, i) => (
          <span key={i} className={i === 0 ? "font-bold text-white" : undefined}>
            {line}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** A word on the drawing: gold for the start and the finish, white otherwise. */
function Label({
  x,
  y,
  children,
  gold = false,
  anchor = "middle",
}: {
  x: number;
  y: number;
  children: ReactNode;
  gold?: boolean;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fill={gold ? GOLD : LINE} fontWeight={gold ? 700 : 400}>
      {children}
    </text>
  );
}

// The oval: straights of 84.39 m and bends of 115.61 m, drawn on a 160 px straight and 60 px bends.
const BEND = 115.61;
const STRAIGHT = 84.39;
const R = 60;
const LEFT = 90;
const RIGHT = 230;
const TOP = 25;
const BOTTOM = TOP + 2 * R;
const MID = TOP + R;

/**
 * The point of the oval `metres` after the finish line (bottom right), running anticlockwise as
 * athletes do, and the unit vector across the track there.
 */
function trackPoint(metres: number) {
  const m = ((metres % 400) + 400) % 400;
  if (m < BEND) {
    const a = Math.PI / 2 - (Math.PI * m) / BEND;
    return {
      x: RIGHT + R * Math.cos(a),
      y: MID + R * Math.sin(a),
      nx: Math.cos(a),
      ny: Math.sin(a),
    };
  }
  if (m < BEND + STRAIGHT) {
    const t = (m - BEND) / STRAIGHT;
    return { x: RIGHT - (RIGHT - LEFT) * t, y: TOP, nx: 0, ny: -1 };
  }
  if (m < 2 * BEND + STRAIGHT) {
    const a = -Math.PI / 2 - (Math.PI * (m - BEND - STRAIGHT)) / BEND;
    return {
      x: LEFT + R * Math.cos(a),
      y: MID + R * Math.sin(a),
      nx: Math.cos(a),
      ny: Math.sin(a),
    };
  }
  const t = (m - 2 * BEND - STRAIGHT) / STRAIGHT;
  return { x: LEFT + (RIGHT - LEFT) * t, y: BOTTOM, nx: 0, ny: 1 };
}

/** A mark across the track: a hurdle, a barrier, the start or the finish line. */
function Across({ at, color = LINE, width = 3 }: { at: number; color?: string; width?: number }) {
  const p = trackPoint(at);
  return (
    <line
      x1={p.x - p.nx * 9}
      y1={p.y - p.ny * 9}
      x2={p.x + p.nx * 9}
      y2={p.y + p.ny * 9}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
    />
  );
}

/** A stretch of the oval, from one point to another, as a path along the track. */
function Stretch({
  from,
  to,
  color,
  width = 14,
}: {
  from: number;
  to: number;
  color: string;
  width?: number;
}) {
  const points: string[] = [];
  for (let m = from; m <= to; m += 2) {
    const p = trackPoint(m);
    points.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  }
  const end = trackPoint(to);
  points.push(`${end.x.toFixed(1)},${end.y.toFixed(1)}`);
  return <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth={width} />;
}

/** The oval and its inner lane line. */
function Oval({ children }: { children?: ReactNode }) {
  return (
    <>
      <rect
        x={LEFT - R}
        y={TOP}
        width={RIGHT - LEFT + 2 * R}
        height={2 * R}
        rx={R}
        fill="none"
        stroke={TARTAN}
        strokeWidth={14}
      />
      <rect
        x={LEFT - R + 5}
        y={TOP + 5}
        width={RIGHT - LEFT + 2 * R - 10}
        height={2 * R - 10}
        rx={R - 5}
        fill="none"
        stroke={LINE}
        strokeOpacity={0.7}
        strokeWidth={1}
      />
      {children}
    </>
  );
}

/** A straight of 8 lanes, from x 20 to x 300, with its finish in a checkerboard. */
function Lanes({ marks = [] }: { marks?: number[] }) {
  return (
    <>
      <rect x={20} y={50} width={280} height={64} fill={TARTAN} />
      {Array.from({ length: 7 }, (_, i) => (
        <line
          key={i}
          x1={20}
          x2={300}
          y1={58 + i * 8}
          y2={58 + i * 8}
          stroke={LINE}
          strokeOpacity={0.7}
          strokeWidth={0.8}
        />
      ))}
      <line x1={22} x2={22} y1={50} y2={114} stroke={LINE} strokeWidth={3} />
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i}>
          <rect x={292} y={50 + i * 8} width={4} height={4} fill="#111214" />
          <rect x={296} y={50 + i * 8} width={4} height={4} fill={LINE} />
          <rect x={292} y={54 + i * 8} width={4} height={4} fill={LINE} />
          <rect x={296} y={54 + i * 8} width={4} height={4} fill="#111214" />
        </g>
      ))}
      {marks.map((x, i) => (
        <line
          key={i}
          x1={x}
          x2={x}
          y1={46}
          y2={118}
          stroke={LINE}
          strokeWidth={3}
          strokeLinecap="round"
        />
      ))}
    </>
  );
}

/** A throwing sector from a circle at (40, 95), with its distance arcs. */
function Sector({ arcs }: { arcs: string[] }) {
  const cx = 40;
  const cy = 95;
  const half = (17.5 * Math.PI) / 180;
  const far = 270;
  const point = (r: number, a: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  return (
    <>
      <path
        d={`M${cx},${cy} L${point(far, -half)} A${far},${far} 0 0 1 ${point(far, half)} Z`}
        fill={GRASS}
      />
      {arcs.map((text, i) => {
        const r = 90 + i * 60;
        return (
          <g key={text}>
            <path
              d={`M${point(r, -half)} A${r},${r} 0 0 1 ${point(r, half)}`}
              fill="none"
              stroke={LINE}
              strokeOpacity={0.6}
            />
            <Label x={cx + r - 14} y={cy + 4}>
              {text}
            </Label>
          </g>
        );
      })}
    </>
  );
}

/** A dotted flight: an arc from one x to another, `height` px over the ground at y. */
function Flight({ from, to, y, height }: { from: number; to: number; y: number; height: number }) {
  const mid = (from + to) / 2;
  return (
    <path
      d={`M${from},${y} Q${mid},${y - 2 * height} ${to},${y}`}
      fill="none"
      stroke={LINE}
      strokeWidth={1.6}
      strokeDasharray="4 4"
    />
  );
}

function Arrow({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return (
    <g stroke={LINE} strokeWidth={1.4} fill="none">
      <line x1={x1} x2={x2} y1={y} y2={y} />
      <path d={`M${x2 - 6},${y - 4} L${x2},${y} L${x2 - 6},${y + 4}`} />
    </g>
  );
}

/** The bracket of what is measured, in gold, from one x to another. */
function Measured({ from, to, y }: { from: number; to: number; y: number }) {
  return (
    <g stroke={GOLD} strokeWidth={1.6}>
      <line x1={from} x2={to} y1={y} y2={y} />
      <line x1={from} x2={from} y1={y - 5} y2={y + 5} />
      <line x1={to} x2={to} y1={y - 5} y2={y + 5} />
    </g>
  );
}

function draw(diagram: Diagram): { drawing: ReactNode; caption: string[]; height?: number } {
  switch (diagram.kind) {
    case "straight":
      return {
        drawing: (
          <>
            <Label x={22} y={36} gold anchor="start">
              {d.blocks}
            </Label>
            <Label x={300} y={36} gold anchor="end">
              {d.finish}
            </Label>
            <Lanes />
          </>
        ),
        caption: [d.straight(diagram.metres), d.lanes],
        height: 126,
      };
    case "hurdles": {
      const scale = 270 / diagram.metres;
      const xs = Array.from(
        { length: diagram.count },
        (_, i) => 22 + (diagram.first + i * diagram.between) * scale,
      );
      return {
        drawing: (
          <>
            <Label x={22} y={36} gold anchor="start">
              {d.start}
            </Label>
            <Label x={300} y={36} gold anchor="end">
              {d.finish}
            </Label>
            <Lanes marks={xs} />
          </>
        ),
        caption: [
          d.hurdles(diagram.count, diagram.heightCm),
          d.hurdleGaps(diagram.first, diagram.between, diagram.last),
        ],
        height: 126,
      };
    }
    case "bend": {
      const start = 400 - diagram.metres;
      const p = trackPoint(start);
      return {
        drawing: (
          <Oval>
            <Stretch from={0} to={start} color="#0a3a7a" width={15} />
            <Across at={start} color={GOLD} />
            <Across at={0} color={GOLD} />
            <Label x={p.x} y={p.y + (p.ny < 0 ? 24 : -14)} gold>
              {d.start}
            </Label>
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {d.finish}
            </Label>
          </Oval>
        ),
        caption: [d.bend(diagram.metres), d.staggered],
      };
    }
    case "lap":
      return {
        drawing: (
          <Oval>
            <Across at={0} color={GOLD} />
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {d.startAndFinish}
            </Label>
          </Oval>
        ),
        caption: [d.oneLap, d.lastHundred],
      };
    case "lap_hurdles":
      return {
        drawing: (
          <Oval>
            {Array.from({ length: 10 }, (_, i) => (
              <Across key={i} at={45 + i * 35} />
            ))}
            <Across at={0} color={GOLD} />
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {d.startAndFinish}
            </Label>
          </Oval>
        ),
        caption: [d.lapHurdles(diagram.heightCm), d.lapHurdleGaps],
      };
    case "laps": {
      const start = (400 - (diagram.metres % 400)) % 400;
      const p = trackPoint(start);
      const together = start === 0;
      return {
        drawing: (
          <Oval>
            <Across at={0} color={GOLD} />
            {!together && <Across at={start} color={GOLD} />}
            {!together && (
              <Label
                x={p.x}
                y={p.y + (p.ny < 0 ? 24 : p.ny > 0.5 ? -14 : 4)}
                gold
                anchor={p.nx > 0.3 ? "end" : "middle"}
              >
                {d.start}
              </Label>
            )}
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {together ? d.startAndFinish : d.finish}
            </Label>
          </Oval>
        ),
        caption: [d.laps(diagram.metres, diagram.quarters), d.lastLap],
      };
    }
    case "steeple": {
      const water = trackPoint(BEND * 1.5 + STRAIGHT);
      return {
        drawing: (
          <Oval>
            {[40, 150, 330, 370].map((m) => (
              <Across key={m} at={m} />
            ))}
            <rect x={water.x + 4} y={water.y - 8} width={22} height={16} rx={3} fill={WATER} />
            <Label x={water.x + 32} y={water.y + 4} anchor="start">
              {d.water}
            </Label>
            <Across at={0} color={GOLD} />
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {d.finish}
            </Label>
          </Oval>
        ),
        caption: [d.steeple, d.steepleNote],
      };
    }
    case "relay_short":
      return {
        drawing: (
          <Oval>
            {[80, 180, 280].map((m) => (
              <Stretch key={m} from={m} to={m + 30} color={GOLD} />
            ))}
            <Across at={0} color={GOLD} />
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {d.startAndFinish}
            </Label>
          </Oval>
        ),
        caption: [d.relayShort, d.relayShortNote],
      };
    case "relay_long":
      return {
        drawing: (
          <Oval>
            <Stretch from={390} to={400} color={GOLD} />
            <Stretch from={0} to={10} color={GOLD} />
            <Label x={RIGHT} y={BOTTOM + 22} gold>
              {d.relayZone}
            </Label>
          </Oval>
        ),
        caption: [d.relayLong, d.relayLongNote],
      };
    case "long_jump":
      return {
        drawing: (
          <>
            <Label x={24} y={92} anchor="start">
              {d.runUp}
            </Label>
            <Arrow x1={24} x2={150} y={104} />
            <rect x={20} y={112} width={160} height={10} fill={TARTAN} />
            <rect x={178} y={112} width={6} height={10} fill={LINE} />
            <rect x={184} y={112} width={116} height={10} fill={SAND} />
            <Flight from={184} to={276} y={110} height={36} />
            <Label x={181} y={140}>
              {d.board}
            </Label>
            <Label x={300} y={140} anchor="end">
              {d.sand}
            </Label>
            <Measured from={181} to={276} y={152} />
            <Label x={228} y={168} gold>
              {d.measured}
            </Label>
          </>
        ),
        caption: [d.attempts],
      };
    case "triple_jump":
      return {
        drawing: (
          <>
            <Label x={24} y={92} anchor="start">
              {d.runUp}
            </Label>
            <Arrow x1={24} x2={80} y={104} />
            <rect x={20} y={112} width={186} height={10} fill={TARTAN} />
            <rect x={88} y={112} width={6} height={10} fill={LINE} />
            <rect x={206} y={112} width={94} height={10} fill={SAND} />
            <Flight from={94} to={138} y={110} height={22} />
            <Flight from={138} to={180} y={110} height={18} />
            <Flight from={180} to={262} y={110} height={30} />
            <Label x={112} y={58}>
              {d.hop}
            </Label>
            <Label x={159} y={102}>
              {d.step}
            </Label>
            <Label x={222} y={62}>
              {d.jump}
            </Label>
            <Label x={91} y={140}>
              {d.board}
            </Label>
            <Label x={300} y={140} anchor="end">
              {d.sand}
            </Label>
            <Measured from={91} to={262} y={152} />
            <Label x={176} y={168} gold>
              {d.measured}
            </Label>
          </>
        ),
        caption: [d.tripleBoard(diagram.boardMetres), d.attempts],
      };
    case "high_jump":
      return {
        drawing: (
          <>
            <rect x={110} y={108} width={130} height={22} rx={3} fill={MAT} />
            <Label x={175} y={123}>
              {d.mat}
            </Label>
            <line x1={120} x2={120} y1={60} y2={140} stroke={LINE} strokeWidth={3} />
            <line x1={230} x2={230} y1={60} y2={140} stroke={LINE} strokeWidth={3} />
            <line x1={116} x2={234} y1={72} y2={72} stroke={GOLD} strokeWidth={4} />
            <path
              d="M30,140 Q90,135 130,95 Q170,40 210,105"
              fill="none"
              stroke={LINE}
              strokeWidth={1.6}
              strokeDasharray="4 4"
            />
            <rect x={20} y={140} width={280} height={6} fill={TARTAN} />
            <Label x={175} y={46} gold>
              {d.bar}
            </Label>
            <Label x={20} y={162} anchor="start">
              {d.curve}
            </Label>
            <Label x={300} y={162} anchor="end">
              {d.heights}
            </Label>
          </>
        ),
        caption: [d.barNote, d.heights],
      };
    case "pole_vault":
      return {
        drawing: (
          <>
            <Label x={20} y={118} anchor="start">
              {d.poleRunUp}
            </Label>
            <Arrow x1={20} x2={140} y={128} />
            <rect x={20} y={138} width={180} height={6} fill={TARTAN} />
            <rect x={210} y={118} width={90} height={22} rx={3} fill={MAT} />
            <Label x={255} y={133}>
              {d.mat}
            </Label>
            <line x1={212} x2={212} y1={40} y2={140} stroke={LINE} strokeWidth={2} />
            <line x1={200} x2={226} y1={40} y2={40} stroke={GOLD} strokeWidth={4} />
            <path d="M200,142 Q160,90 196,44" fill="none" stroke={LINE} strokeWidth={3} />
            <path
              d="M200,44 Q230,20 250,118"
              fill="none"
              stroke={LINE}
              strokeWidth={1.6}
              strokeDasharray="4 4"
            />
            <Label x={160} y={80} anchor="end">
              {d.pole}
            </Label>
            <Label x={236} y={34} gold anchor="start">
              {d.bar}
            </Label>
            <Label x={200} y={162}>
              {d.box}
            </Label>
          </>
        ),
        caption: [d.heights],
      };
    case "shot_put":
      return {
        drawing: (
          <>
            <Sector arcs={["10 m", "15 m", "20 m"]} />
            <circle cx={40} cy={95} r={10} fill={TARTAN} stroke={LINE} strokeWidth={2} />
          </>
        ),
        caption: [d.circle(2.135), d.sector],
      };
    case "cage":
      return {
        drawing: (
          <>
            <Sector arcs={["40 m", "60 m", "80 m"]} />
            <path d="M34,75 L22,82 L22,108 L34,115" fill="none" stroke={GOLD} strokeWidth={2.5} />
            <circle cx={40} cy={95} r={9} fill={TARTAN} stroke={LINE} strokeWidth={2} />
            <Label x={20} y={66} gold anchor="start">
              {d.cage}
            </Label>
          </>
        ),
        caption: [d.circle(diagram.circleMetres), d.sector],
      };
    case "javelin":
      return {
        drawing: (
          <>
            <Sector arcs={["40 m", "60 m", "80 m"]} />
            <rect x={0} y={90} width={40} height={10} fill={TARTAN} />
            <path d="M36,84 Q44,95 36,106" fill="none" stroke={LINE} strokeWidth={2.5} />
            <Label x={4} y={124} anchor="start">
              {d.runUp}
            </Label>
            <Label x={40} y={140}>
              {d.line}
            </Label>
          </>
        ),
        caption: [d.javelinRunUp, d.javelinNote],
      };
    case "road":
      return {
        drawing: (
          <>
            <path
              d="M24,140 C70,70 110,130 160,110 S220,40 296,80"
              fill="none"
              stroke={ROAD}
              strokeWidth={12}
              strokeLinecap="round"
            />
            <path
              d="M24,140 C70,70 110,130 160,110 S220,40 296,80"
              fill="none"
              stroke={LINE}
              strokeWidth={1.4}
              strokeDasharray="6 6"
            />
            <circle cx={24} cy={140} r={6} fill={GOLD} />
            <circle cx={160} cy={110} r={5} fill={LINE} />
            <circle cx={232} cy={56} r={5} fill={LINE} />
            <circle cx={296} cy={80} r={6} fill={GOLD} />
            <Label x={40} y={162} gold anchor="start">
              {d.start}
            </Label>
            <Label x={160} y={136}>
              {d.half}
            </Label>
            <Label x={232} y={36}>
              {d.wall}
            </Label>
            <Label x={300} y={106} gold anchor="end">
              {d.marathonFinish}
            </Label>
          </>
        ),
        caption: [d.road],
      };
    case "combined":
      return {
        drawing: <Combined events={diagram.events} />,
        caption: [d.combined(diagram.events.length)],
        height: Math.ceil(diagram.events.length / 4) * 38 + 12,
      };
  }
}

/** The events of a combined event, as tiles: the list only, not a programme. */
function Combined({ events }: { events: string[] }) {
  const perRow = 4;
  const w = 70;
  const h = 30;
  const top = 10;
  return (
    <>
      {events.map((name, i) => {
        const x = 12 + (i % perRow) * (w + 6);
        const y = top + Math.floor(i / perRow) * (h + 8);
        return (
          <g key={name}>
            <rect x={x} y={y} width={w} height={h} rx={6} fill="#0a3a7a" />
            <Label x={x + w / 2} y={y + 19}>
              {name}
            </Label>
          </g>
        );
      })}
    </>
  );
}
