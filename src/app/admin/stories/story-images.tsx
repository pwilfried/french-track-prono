import { ImageResponse } from "next/og";
import { Children, cloneElement, isValidElement, type ReactNode } from "react";

import { ANIMAL_DRAWINGS, INK as OUTLINE } from "@/components/band/animal-drawings";
import { SINGLET_OUTLINE, SingletPatternShapes } from "@/components/game/singlet";
import { kitOf } from "@/components/game/singlet-kits";
import { animalOf, BAND_ORDER } from "@/domain/band";
import type {
  EveningStory,
  OfficialPodium,
  PlayersPodium,
  StoryChallenge,
  StoryFinal,
} from "@/domain/evening-story";

import { messages } from "../../messages.fr";
import { loadCardFonts } from "../../profil/card-fonts";
import { intrinsic } from "../../profil/share-figure";

const text = messages.storyImages;

/** The four images, by their address. */
export const STORY_VISUALS = ["pronos", "podium", "defi", "bilan"] as const;
export type StoryVisual = (typeof STORY_VISUALS)[number];

export type StoryImageInput = {
  story: EveningStory;
  /** YYYY-MM-DD. */
  day: string;
  /** The final to draw; without it, the one the evening proposes. */
  eventId?: string;
  site: string;
};

export const STORY_HEADERS = { "Cache-Control": "private, no-store" };

// The colours of the game direction, fixed: an image, one version only, on the night.
const NIGHT = "#052B5C";
const DEEP = "#041F45";
const INK = "#F8F8F8";
const INK_SOFT = "#B7C6E0";
const INK_NOTE = "#D6E0F0";
const RED = "#E03020";
const GOLD = "#FFC857";
const BOARD = "#111214";
const TRACK = "#C24A33";
const SLATE = "#4A5A78";
const SEAT_OFF = "#2A5796";
const MEDALS = ["#E9B949", "#C9CDD3", "#B9774A"];
const DISPLAY = "Barlow Condensed";

/** The mock-ups are drawn at a third of the image: 360 × 640. */
const px = (n: number) => Math.round(n * 3);

/** The largest size, up to `max`, at which one line of condensed capitals stays in `width`. */
const fit = (line: string, max: number, width = 312) =>
  Math.min(max, Math.floor(width / (line.length * 0.5)));

const eventName = (final: StoryFinal) => messages.events.name(final.discipline, final.gender);

function Dot({ index }: { index: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        width: px(16),
        height: px(16),
        borderRadius: px(8),
        background: MEDALS[index],
        color: BOARD,
        fontFamily: DISPLAY,
        fontWeight: 800,
        fontSize: px(12),
      }}
    >
      {String(index + 1)}
    </div>
  );
}

/** An athlete's singlet, as `Singlet` draws it, without the hook the renderer cannot run. */
function Kit({ country, width }: { country: string; width: number }) {
  const kit = kitOf(country);
  return (
    <svg width={px(width)} height={px((width * 64) / 60)} viewBox="0 0 60 64">
      <clipPath id="story-singlet">
        <path d={SINGLET_OUTLINE} />
      </clipPath>
      <g clipPath="url(#story-singlet)">
        <rect width="60" height="64" fill={kit.base} />
        {intrinsic(<SingletPatternShapes kit={kit} />)}
        <rect x="17" y="34" width="26" height="18" rx="2" fill="#FFFFFF" />
      </g>
      <path d={SINGLET_OUTLINE} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="1.2" />
    </svg>
  );
}

/** The frame of the four images: the evening at the top, the brand and the address at the foot. */
function frame(input: StoryImageInput, footBottom: number, children: ReactNode) {
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        background: NIGHT,
        color: INK,
        fontSize: px(13),
      }}
    >
      <div
        style={{
          position: "absolute",
          left: px(24),
          right: px(24),
          bottom: px(546),
          display: "flex",
          lineHeight: 1.4,
          color: INK_SOFT,
        }}
      >
        {messages.eveningCard.when(input.story.competitionName, input.day)}
      </div>
      {children}
      <div
        style={{
          position: "absolute",
          left: px(24),
          right: px(24),
          bottom: px(footBottom),
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            padding: `0 ${px(8)}px`,
            background: RED,
            color: "#FFFFFF",
            fontFamily: DISPLAY,
            fontWeight: 800,
            fontSize: px(16),
            lineHeight: 1.5,
          }}
        >
          {messages.eveningCard.brand}
        </div>
        <div style={{ display: "flex" }}>{input.site}</div>
      </div>
    </div>
  );
}

function Title({ lines, size }: { lines: readonly string[]; size: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        fontFamily: DISPLAY,
        fontWeight: 900,
        lineHeight: 0.92,
      }}
    >
      {lines.map((line) => (
        <div
          key={line}
          style={{ display: "flex", whiteSpace: "nowrap", fontSize: px(fit(line, size)) }}
        >
          {line.toLocaleUpperCase("fr")}
        </div>
      ))}
    </div>
  );
}

const head = { position: "absolute", left: px(24), width: px(312), top: px(100) } as const;

/** « Le podium des joueurs »: each athlete runs as far as the share of players who chose them. */
function lanes(input: StoryImageInput, final: StoryFinal, podium: PlayersPodium) {
  const event = eventName(final);
  return frame(
    input,
    44,
    <div style={{ display: "flex" }}>
      <div style={{ ...head, display: "flex", flexDirection: "column" }}>
        <Title lines={text.playersTitle} size={56} />
        <div style={{ display: "flex", alignItems: "baseline", marginTop: px(8), gap: px(8) }}>
          <div
            style={{
              display: "flex",
              fontFamily: DISPLAY,
              fontWeight: 800,
              fontSize: px(fit(event, 24, 210)),
              color: GOLD,
            }}
          >
            {event}
          </div>
          <div style={{ display: "flex", color: INK_NOTE }}>{text.beforeFinal}</div>
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: px(246),
          width: px(360),
          display: "flex",
          flexDirection: "column",
          background: TRACK,
          borderBottom: `${px(2)}px solid ${INK}`,
        }}
      >
        {podium.athletes.slice(0, 5).map((athlete, i) => {
          // The singlet starts at 16; at 100 % it reaches the finish line.
          const x = 16 + (athlete.percent / 100) * 268;
          const behind = athlete.percent >= 30;
          return (
            <div
              key={athlete.athleteId}
              style={{
                position: "relative",
                display: "flex",
                height: px(57),
                borderTop: `${px(2)}px solid ${INK}`,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: px(16),
                  top: px(3),
                  width: px(296),
                  display: "flex",
                  alignItems: "center",
                  gap: px(6),
                }}
              >
                {i < 3 && <Dot index={i} />}
                <div
                  style={{
                    display: "block",
                    maxWidth: px(272),
                    overflow: "hidden",
                    whiteSpace: "nowrap",
                    textOverflow: "ellipsis",
                  }}
                >
                  {athlete.name}
                </div>
              </div>
              <div style={{ position: "absolute", left: px(x), top: px(20), display: "flex" }}>
                <Kit country={athlete.countryCode} width={32} />
              </div>
              <div
                style={{
                  position: "absolute",
                  top: px(22),
                  ...(behind ? { right: px(360 - x + 8) } : { left: px(x + 42) }),
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontWeight: 900,
                  fontSize: px(28),
                  color: "#FFFFFF",
                }}
              >
                {text.percent(athlete.percent)}
              </div>
            </div>
          );
        })}
        {/* The finish line: two columns of squares. */}
        <svg
          width={px(14)}
          height={px(57 * 5)}
          viewBox="0 0 14 285"
          style={{ position: "absolute", left: px(320), top: 0 }}
        >
          <rect width="14" height="285" fill={INK} />
          {Array.from({ length: 41 }, (_, row) => (
            <rect key={row} x={row % 2 ? 7 : 0} y={row * 7} width="7" height="7" fill={BOARD} />
          ))}
        </svg>
      </div>
      <div
        style={{
          position: "absolute",
          left: px(24),
          top: px(538),
          display: "flex",
          fontSize: px(12),
          color: INK_NOTE,
        }}
      >
        {text.playersNote(final.gender)}
      </div>
    </div>,
  );
}

/** The column of each step: the winner in the middle, then the others around. */
const STEPS = { 1: { height: 136, width: 112 }, 2: { height: 100 }, 3: { height: 80 } } as const;

/** « Le vrai podium » against the one the players saw. */
function official(
  input: StoryImageInput,
  final: StoryFinal,
  podium: OfficialPodium,
  seen: PlayersPodium["athletes"],
) {
  const [first, second, ...rest] = podium.steps;
  const columns = [second!, first!, ...rest];
  // Three columns as in the mock-up; more of them (a tie) share the width.
  const widthOf = (rank: 1 | 2 | 3) =>
    columns.length > 3 ? Math.floor(312 / columns.length) : rank === 1 ? STEPS[1].width : 100;
  const top = seen.slice(0, 3);
  const small = top.reduce((sum, a) => sum + a.name.length, 0) > 55;
  return frame(
    input,
    44,
    <div style={{ display: "flex" }}>
      <div style={{ ...head, display: "flex" }}>
        <Title lines={text.officialTitle(final.discipline, podium.surprise)} size={56} />
      </div>
      <div
        style={{
          position: "absolute",
          left: px(24),
          top: px(188),
          width: px(312),
          height: px(264),
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
        }}
      >
        {columns.map((step) => (
          <div
            key={step.athleteId}
            style={{
              width: px(widthOf(step.rank)),
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                textAlign: "center",
                padding: `0 ${px(2)}px`,
                marginBottom: px(4),
                fontFamily: DISPLAY,
                fontWeight: 800,
                fontSize: px(step.name.length > 26 ? 15 : 18),
                lineHeight: 1,
                wordBreak: "break-word",
              }}
            >
              {step.name}
            </div>
            <Kit country={step.countryCode} width={step.rank === 1 ? 60 : 52} />
            <div
              style={{
                width: "100%",
                height: px(STEPS[step.rank].height),
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                paddingTop: px(8),
                background: MEDALS[step.rank - 1],
                color: BOARD,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontWeight: 900,
                  fontSize: px(step.rank === 1 ? 40 : 32),
                  lineHeight: 1,
                }}
              >
                {text.percent(step.percent)}
              </div>
              <div style={{ display: "flex", fontSize: px(12) }}>
                {text.had(step.rank, final.gender)}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: px(452),
          width: px(360),
          height: px(22),
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: TRACK,
          borderTop: `${px(2)}px solid ${INK}`,
          borderBottom: `${px(2)}px solid ${INK}`,
        }}
      >
        <div style={{ display: "flex", height: px(2), background: INK }} />
      </div>
      <div
        style={{
          position: "absolute",
          left: px(24),
          top: px(480),
          width: px(312),
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", color: INK_NOTE }}>{text.seen}</div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            columnGap: px(14),
            rowGap: px(2),
            marginTop: px(4),
            fontSize: px(small ? 11 : 13),
          }}
        >
          {top.map((athlete, i) => (
            <div key={athlete.athleteId} style={{ display: "flex", gap: px(6) }}>
              <Dot index={i} />
              <div style={{ display: "flex" }}>{athlete.name}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", marginTop: px(6), color: INK_NOTE }}>
          {text.perfect(podium.perfectPercent)}
        </div>
      </div>
    </div>,
  );
}

/** Head and shoulders of a spectator, seat `i` of five rows of twenty. */
function Seat({ i, on }: { i: number; on: boolean }) {
  const row = Math.floor(i / 20);
  const x = 12 + (i % 20) * 15.6 + (row % 2 ? 7.8 : 0);
  const y = 14 + row * 26;
  const fill = on ? GOLD : SEAT_OFF;
  return (
    <g>
      <circle cx={x} cy={y} r="4.4" fill={fill} />
      <path d={`M${x - 6.6} ${y + 15} v-4 a6.6 5.6 0 0 1 13.2 0 v4 z`} fill={fill} />
    </g>
  );
}

/** « Battez FrenchTrack »: a hundred spectators, one lit per hundredth of the players. */
function challenge(input: StoryImageInput, final: StoryFinal, figures: StoryChallenge) {
  const long = figures.podium.some((a) => a.name.length > 28);
  return frame(
    input,
    44,
    <div style={{ display: "flex" }}>
      <div
        style={{
          ...head,
          top: px(98),
          display: "flex",
          flexDirection: "column",
          fontFamily: DISPLAY,
          fontWeight: 900,
        }}
      >
        <div style={{ display: "flex", fontSize: px(144), lineHeight: 0.92, color: GOLD }}>
          {text.percent(figures.beatenPercent)}
        </div>
        <div style={{ display: "flex", fontSize: px(34), lineHeight: 0.98 }}>
          {text.beaten(figures.beatenPercent).toLocaleUpperCase("fr")}
        </div>
      </div>
      <svg
        role="img"
        aria-label={text.crowd(figures.beatenPercent)}
        width={px(324)}
        height={px(136)}
        viewBox="0 0 324 136"
        style={{ position: "absolute", left: px(18), top: px(302) }}
      >
        {Array.from({ length: 100 }, (_, i) =>
          intrinsic(<Seat key={i} i={i} on={i < figures.beatenPercent} />),
        )}
      </svg>
      <div
        style={{
          position: "absolute",
          left: px(24),
          top: px(442),
          width: px(312),
          display: "flex",
          alignItems: "center",
          gap: px(12),
          padding: `${px(10)}px ${px(14)}px`,
          borderRadius: px(6),
          background: INK,
          color: BOARD,
          transform: "rotate(-1.5deg)",
        }}
      >
        <div
          style={{
            width: px(206),
            display: "flex",
            flexDirection: "column",
            fontSize: px(long ? 10 : 13),
          }}
        >
          <div style={{ display: "flex", marginBottom: px(4), fontSize: px(12), color: SLATE }}>
            {text.theirPodium(eventName(final))}
          </div>
          {figures.podium.map((athlete, i) => (
            <div
              key={athlete.athleteId}
              style={{ display: "flex", alignItems: "center", gap: px(8), height: px(19) }}
            >
              <Dot index={i} />
              <div
                style={{
                  display: "block",
                  maxWidth: px(182),
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                  textOverflow: "ellipsis",
                }}
              >
                {athlete.name}
              </div>
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            flex: 1,
            justifyContent: "flex-end",
            alignItems: "baseline",
            gap: px(2),
            fontFamily: DISPLAY,
            fontWeight: 900,
          }}
        >
          <div style={{ display: "flex", fontSize: px(44) }}>{String(figures.points)}</div>
          <div style={{ display: "flex", fontSize: px(20) }}>{text.pointsUnit(figures.points)}</div>
        </div>
      </div>
    </div>,
  );
}

/** A head of the band on the night: its dark strokes (the horns of the impala) turn cream. */
const onNight = (head: ReactNode) =>
  Children.map(intrinsic(head), (shape) =>
    isValidElement<{ stroke?: string; strokeWidth?: number }>(shape) &&
    shape.props.stroke === OUTLINE &&
    shape.props.strokeWidth === 3
      ? cloneElement(shape, { stroke: "#F3E3C7" })
      : shape,
  );

/** « La soirée en chiffres »: the scoreboard, and the animals of the families that competed. */
function recap(input: StoryImageInput) {
  const figures = input.story.recap;
  if (!figures.ready) return null;
  const best = input.story.finals.find((f) => f.eventId === figures.bestGuessed);
  const bestLine = best ? text.bestGuessed(eventName(best)) : null;
  const animals = BAND_ORDER.filter((animal) =>
    figures.families.some((family) => animalOf(family) === animal),
  );
  // Seven heads still hold on the line.
  const headWidth = Math.min(48, Math.floor(312 / Math.max(animals.length, 1)));
  const rows = [
    [text.players(figures.players), figures.players],
    [text.predictions(figures.predictions), figures.predictions],
    [text.finals(figures.finals), figures.finals],
    [text.perfectPodiums(figures.perfectPodiums), figures.perfectPodiums],
  ] as const;
  return frame(
    input,
    48,
    <div style={{ display: "flex" }}>
      <div style={{ ...head, display: "flex" }}>
        <Title lines={text.recapTitle} size={56} />
      </div>
      {/* The two posts of the board. */}
      <div
        style={{
          position: "absolute",
          left: px(76),
          top: px(470),
          width: px(208),
          height: px(56),
          display: "flex",
          borderLeft: `${px(8)}px solid ${DEEP}`,
          borderRight: `${px(8)}px solid ${DEEP}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: px(16),
          top: px(210),
          width: px(328),
          display: "flex",
          padding: px(8),
          background: DEEP,
          borderRadius: px(4),
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            padding: `${px(10)}px ${px(14)}px ${px(12)}px`,
            backgroundColor: BOARD,
            backgroundImage: "radial-gradient(circle, rgba(255,200,87,0.12) 3px, transparent 4px)",
            backgroundSize: `${px(5)}px ${px(5)}px`,
            color: GOLD,
            fontFamily: DISPLAY,
            fontWeight: 800,
          }}
        >
          {rows.map(([label, value]) => (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: px(52),
              }}
            >
              <div style={{ display: "flex", fontSize: px(24) }}>{label}</div>
              <div style={{ display: "flex", fontSize: px(56), fontWeight: 900 }}>
                {value.toLocaleString("fr-FR")}
              </div>
            </div>
          ))}
          {bestLine && (
            <div
              style={{
                display: "flex",
                marginTop: px(6),
                fontSize: px(fit(bestLine, 18, 284)),
                color: "#D9AE57",
              }}
            >
              {bestLine}
            </div>
          )}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: px(520),
          width: px(360),
          height: px(26),
          display: "flex",
          background: TRACK,
          borderTop: `${px(2)}px solid ${INK}`,
          borderBottom: `${px(2)}px solid ${INK}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: px(24),
          top: px(484),
          width: px(312),
          display: "flex",
          justifyContent: animals.length > 1 ? "space-between" : "center",
        }}
      >
        {animals.map((animal) => (
          <svg
            key={animal}
            width={px(headWidth)}
            height={px((headWidth * 62) / 56)}
            viewBox="4 0 56 62"
          >
            {onNight(ANIMAL_DRAWINGS[animal].head)}
          </svg>
        ))}
      </div>
    </div>,
  );
}

/**
 * The drawing of an image (mock-ups boards/2618), or null when it is not ready: not one figure is
 * drawn then. No pseudo, e-mail, league or photo: `EveningStory` holds none.
 */
export function storyDrawing(visual: StoryVisual, input: StoryImageInput) {
  if (visual === "bilan") return recap(input);
  const { story } = input;
  const key = ({ pronos: "playersPodium", podium: "officialPodium", defi: "challenge" } as const)[
    visual
  ];
  const id = input.eventId ?? story.proposed[key];
  const final = story.finals.find((f) => f.eventId === id);
  if (!final) return null;
  if (visual === "pronos") {
    return final.playersPodium.ready ? lanes(input, final, final.playersPodium) : null;
  }
  if (visual === "defi") {
    return final.challenge.ready ? challenge(input, final, final.challenge) : null;
  }
  // The official podium is ready only once the players' one is.
  return final.officialPodium.ready && final.playersPodium.ready
    ? official(input, final, final.officialPodium, final.playersPodium.athletes)
    : null;
}

/** An image of the evening as a story (1080 × 1920, #2620); null when it is not ready. */
export async function storyImage(visual: StoryVisual, input: StoryImageInput) {
  const drawing = storyDrawing(visual, input);
  if (!drawing) return null;
  const fonts = await loadCardFonts();
  return new ImageResponse(drawing, {
    width: 1080,
    height: 1920,
    // None read: the default font of next/og.
    ...(fonts.length > 0 ? { fonts } : {}),
    headers: STORY_HEADERS,
  });
}
