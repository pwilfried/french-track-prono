import { ImageResponse } from "next/og";

import { SEASON_CARD_PALETTE } from "@/components/band/season-card-palette";
import type { SeasonCard } from "@/domain/season-card";

import { messages } from "../../messages.fr";
import { loadCardFonts } from "../card-fonts";
import { SHARE_FIGURE, shareFigure } from "../share-figure";

const text = messages.seasonCard;

/** The pseudo's size: up to 24 characters fit on two lines at most, never past the edges. */
const pseudoSize = (pseudo: string) => (pseudo.length <= 12 ? 92 : pseudo.length <= 18 ? 76 : 64);

// The game direction's tokens (#1490), as fixed colours: the card is an image, not a page.
const NIGHT = "#052B5C";
const CARD = "#0A3A7A";
const INK = "#F8F8F8";
const INK_SOFT = "#B7C6E0";
const GOLD = "#FFC857";
const TARTAN = "#C24A33";

/**
 * The season card as a story image (1080 × 1920, #388, #1490), in the game direction: a night
 * sky, the finish-line checkers on top, the athlete in their outfit (#2587) framed in the colour
 * of its animal (#900), the pseudo, the points in gold, the best shot, and the tartan track at the bottom.
 * Never the e-mail, the sex or the disciplines.
 */
export async function seasonCardImage(card: SeasonCard) {
  const fonts = await loadCardFonts();
  const event = card.best ? messages.events.name(card.best.discipline, card.best.gender) : null;
  const { animal } = card.outfit;
  const { background: ring } = SEASON_CARD_PALETTE[animal];
  // Everyone may wear the hare: without points in its family, it is the mascot (#900).
  const family =
    animal === "lievre" && card.animal !== "lievre" ? text.mascot : messages.band.families[animal];
  const lanes = 4;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: NIGHT,
        color: INK,
        fontSize: 44,
      }}
    >
      {/* The finish line: two rows of checkers. */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {[0, 1].map((row) => (
          <div key={row} style={{ display: "flex" }}>
            {Array.from({ length: 36 }, (_, i) => (
              <div
                key={i}
                style={{ width: 30, height: 30, background: (i + row) % 2 === 0 ? "#111214" : INK }}
              />
            ))}
          </div>
        ))}
      </div>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "50px 90px 50px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 8, color: INK_SOFT }}>
            {text.brand}
          </div>
          <div style={{ fontSize: 76, fontWeight: 900, letterSpacing: 4 }}>
            {text.title.toLocaleUpperCase("fr")}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28 }}>
          {/* The frame wears the animal's colour; the athlete stands on their own light panel. */}
          <div
            style={{
              display: "flex",
              padding: 14,
              borderRadius: 54,
              background: ring,
            }}
          >
            <div
              style={{
                display: "flex",
                padding: "20px 30px 0",
                borderRadius: 40,
                background: SHARE_FIGURE.backdrop,
              }}
            >
              {shareFigure(card.outfit, 290, fonts.length > 0 ? "Barlow Condensed" : undefined)}
            </div>
          </div>
          <div
            style={{
              fontSize: 40,
              fontWeight: 700,
              letterSpacing: 4,
              textAlign: "center",
              color: GOLD,
            }}
          >
            {text.animal(messages.band.animals[animal], family)}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            width: "100%",
          }}
        >
          <div
            style={{
              fontSize: pseudoSize(card.pseudo),
              fontWeight: 700,
              textAlign: "center",
              maxWidth: "100%",
              wordBreak: "break-word",
            }}
          >
            {card.pseudo}
          </div>
          {card.club && (
            <div style={{ fontSize: 40, textAlign: "center", maxWidth: "100%", color: INK_SOFT }}>
              {card.club}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 20 }}>
            {/* A string: satori refuses a number as the only child of an element. */}
            <span style={{ fontSize: 260, fontWeight: 900, lineHeight: 1, color: GOLD }}>
              {String(card.points)}
            </span>
            <span style={{ fontSize: 68, fontWeight: 700, color: GOLD }}>
              {text.points(card.points)}
            </span>
          </div>
          <div style={{ fontSize: 52 }}>
            {card.rank ? text.rank(card.rank, card.players) : text.notRanked}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            width: "100%",
            padding: "36px 40px",
            borderRadius: 40,
            background: CARD,
            border: `4px solid ${GOLD}`,
          }}
        >
          <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: 4, color: INK_SOFT }}>
            {text.bestShot}
          </div>
          <div
            style={{
              fontSize: 50,
              fontWeight: 700,
              textAlign: "center",
              maxWidth: "100%",
              wordBreak: "break-word",
            }}
          >
            {event
              ? card.best?.perfect
                ? messages.profile.bestPerfect(event)
                : event
              : text.noBestShot}
          </div>
          {card.best && (
            <div style={{ fontSize: 56, fontWeight: 900, color: "#2BB673" }}>
              {messages.profile.bestPoints(card.best.points)}
            </div>
          )}
        </div>

        <div style={{ fontSize: 36, fontWeight: 700, textAlign: "center" }}>{text.footer}</div>
      </div>

      {/* The tartan track at the bottom: its white lane lines. */}
      <div style={{ display: "flex", flexDirection: "column", background: TARTAN }}>
        {Array.from({ length: lanes }, (_, i) => (
          <div key={i} style={{ display: "flex", height: 36, borderTop: "5px solid #FFFFFF" }} />
        ))}
      </div>
    </div>,
    {
      width: 1080,
      height: 1920,
      // None read: the default font of next/og.
      ...(fonts.length > 0 ? { fonts } : {}),
      // A pseudo may hold an emoji.
      emoji: "twemoji",
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
