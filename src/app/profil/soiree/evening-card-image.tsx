import { ImageResponse } from "next/og";

import type { EveningCard } from "@/domain/evening-card";
import type { Outfit } from "@/domain/outfit";

import { messages } from "../../messages.fr";
import { loadCardFonts } from "../card-fonts";
import { SHARE_FIGURE, shareFigure } from "../share-figure";

const text = messages.eveningCard;

// The game direction's tokens (#1490), as fixed colours: the card is an image, not a page, and
// it has one version only, on the night (#1353).
const NIGHT = "#052B5C";
const INK = "#F8F8F8";
const INK_SOFT = "#B7C6E0";
const INK_NOTE = "#D6E0F0";
const PAPER = "#F8F8F8";
const RED = "#E03020";
const GOLD = "#FFC857";
const LIT = GOLD;
const OFF = "#8A7340";
const BOARD = "#111214";
const FRAME = "#041F45";
const GREEN = "#0F6E42";
const SLATE = "#4A5A78";

/** The pseudo's size on the bib: up to 24 characters fit on two lines at most. */
const pseudoSize = (pseudo: string) => (pseudo.length <= 14 ? 48 : pseudo.length <= 20 ? 42 : 38);

/** The bib number's size: four digits stay inside the bib. */
const numberSize = (n: number) => (n < 100 ? 288 : n < 1000 ? 260 : 220);

/** A safety pin of the bib, as in the mock-up. */
function Pin({ left, rotate }: { left: boolean; rotate: number }) {
  return (
    <svg
      width="90"
      height="36"
      viewBox="0 0 30 12"
      style={{
        position: "absolute",
        top: left ? 132 : 141,
        ...(left ? { left: 24 } : { right: 30 }),
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <path
        d="M3 6 C3 2.5 6 1.5 9 1.5 L27 1.5 M9 10.5 L27 10.5 C29 10.5 29 8 27 8 L8 8"
        fill="none"
        stroke="#7E93B8"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="4" cy="6" r="2.6" fill="#9DB0D0" />
    </svg>
  );
}

/**
 * « Ma soirée » as a story image (1080 × 1920, #1353), « le dossard devant le tableau »: the bib
 * says who and how much (number, pseudo, total, place and move in the league), the LED board says
 * where the points came from (five rows at most), the athlete in their outfit beside the title
 * (#2587). The player's own figures only.
 */
export async function eveningCardImage(card: EveningCard, outfit: Outfit, site: string) {
  const loaded = await loadCardFonts();
  const display = loaded.length > 0 ? "Barlow Condensed" : undefined;
  const best = card.best;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: NIGHT,
        color: INK,
        fontSize: 36,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 30, padding: "48px 60px 0" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontFamily: display, fontWeight: 900, fontSize: 132, lineHeight: 0.95 }}>
            {text.title}
          </div>
          <div style={{ fontSize: 36, color: INK_SOFT }}>
            {text.when(card.competition, card.day)}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            padding: "12px 12px 0",
            borderRadius: 30,
            background: SHARE_FIGURE.backdrop,
          }}
        >
          {shareFigure(outfit, 240, display)}
        </div>
      </div>

      {/* The board comes first so the bib, drawn after it, lies in front (satori has no
          z-index); « column-reverse » puts the bib back on top of the page. */}
      <div style={{ display: "flex", flexDirection: "column-reverse" }}>
        {/* The LED board: the finals that scored lit, those at 0 dimmed but readable. */}
        <div
          style={{
            display: "flex",
            margin: "-42px 42px 0",
            padding: 24,
            background: FRAME,
            borderRadius: 12,
          }}
        >
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              padding: "84px 36px 36px",
              backgroundColor: BOARD,
              backgroundImage:
                "radial-gradient(circle, rgba(255,200,87,0.10) 3px, transparent 4px)",
              backgroundSize: "15px 15px",
              fontFamily: display,
              fontWeight: 800,
              fontSize: 54,
              lineHeight: "69px",
              letterSpacing: 3,
            }}
          >
            {card.board.finals.map((f) => (
              <div
                key={f.eventId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 24,
                  color: f.points > 0 ? LIT : OFF,
                }}
              >
                <span
                  style={{ overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}
                >
                  {messages.events.name(f.discipline, f.gender).toLocaleUpperCase("fr")}
                </span>
                <span style={{ display: "flex", gap: 30, flexShrink: 0 }}>
                  {f.joker && (
                    <span style={{ background: GOLD, color: BOARD, padding: "0 15px" }}>
                      {text.joker(f.joker)}
                    </span>
                  )}
                  <span>{text.points(f.points)}</span>
                </span>
              </div>
            ))}
            {card.board.others > 0 && (
              <div style={{ display: "flex", color: OFF }}>
                {text.others(card.board.others).toLocaleUpperCase("fr")}
              </div>
            )}
          </div>
        </div>

        {/* The bib, pinned slightly askew in front of the board. */}
        <div style={{ display: "flex", justifyContent: "center", paddingTop: 54 }}>
          <div
            style={{
              position: "relative",
              width: 804,
              display: "flex",
              flexDirection: "column",
              background: PAPER,
              color: NIGHT,
              borderRadius: 15,
              transform: "rotate(-2.5deg)",
              boxShadow: "0 36px 72px rgba(2,14,32,0.5)",
            }}
          >
            <div
              style={{
                height: 102,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: RED,
                borderRadius: "15px 15px 0 0",
                fontFamily: display,
                fontWeight: 800,
                fontSize: 48,
                color: "#FFFFFF",
              }}
            >
              {text.brand}
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                padding: "6px 54px 30px",
              }}
            >
              {/* A string: satori refuses a number as the only child of an element. */}
              <div
                style={{
                  fontFamily: display,
                  fontWeight: 900,
                  fontSize: numberSize(card.bib.number),
                  lineHeight: 1,
                  color: "#111214",
                }}
              >
                {String(card.bib.number)}
              </div>
              <div
                style={{
                  fontSize: pseudoSize(card.pseudo),
                  fontWeight: 600,
                  textAlign: "center",
                  maxWidth: "100%",
                  wordBreak: "break-all",
                }}
              >
                {card.pseudo}
              </div>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 36,
                margin: "0 30px",
                padding: "30px 18px 36px",
                borderTop: "6px dashed #C9C1AA",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  flexShrink: 0,
                  fontFamily: display,
                  fontWeight: 900,
                  color: GREEN,
                }}
              >
                <span style={{ fontSize: 126, lineHeight: 0.9 }}>{text.total(card.total)}</span>
                <span style={{ fontSize: 54, marginLeft: 9 }}>{text.unit}</span>
              </div>
              {card.place && (
                <div
                  style={{
                    flex: 1,
                    fontSize: 36,
                    lineHeight: 1.35,
                    color: SLATE,
                    wordBreak: "break-word",
                  }}
                >
                  {text.place(card.place.rank, card.place.league, card.place.rankBefore)}
                </div>
              )}
            </div>
            <Pin left rotate={-14} />
            <Pin left={false} rotate={11} />
          </div>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          margin: "42px 60px 0",
          fontSize: 36,
          lineHeight: 1.45,
          color: INK_NOTE,
        }}
      >
        {best
          ? text.best(
              messages.events.name(best.discipline, best.gender),
              best.points,
              best.perfect,
              best.joker === "double",
            )
          : text.noBest}
      </div>
      <div style={{ flex: 1, display: "flex" }} />
      <div style={{ display: "flex", margin: "0 60px 54px", fontSize: 36, fontWeight: 600 }}>
        {site}
      </div>
    </div>,
    {
      width: 1080,
      height: 1920,
      // None read: the default font of next/og.
      ...(loaded.length > 0 ? { fonts: loaded } : {}),
      // A pseudo may hold an emoji.
      emoji: "twemoji",
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
