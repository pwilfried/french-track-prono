import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The family of the titles. */
export const CARD_DISPLAY_FONT = "Barlow Condensed";

const BARLOW = "node_modules/@fontsource/barlow-condensed/files";

const FONT_FILES = [
  // The text font first: the default of next/og, which fonts given replace.
  {
    name: "geist",
    weight: 400,
    file: "node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf",
  },
  {
    name: CARD_DISPLAY_FONT,
    weight: 800,
    file: `${BARLOW}/barlow-condensed-latin-800-normal.woff`,
  },
  {
    name: CARD_DISPLAY_FONT,
    weight: 900,
    file: `${BARLOW}/barlow-condensed-latin-900-normal.woff`,
  },
] as const;

type Font = { name: string; data: Buffer; weight: 400 | 800 | 900; style: "normal" };

let fonts: Promise<Font[]> | null = null;

/**
 * The fonts of every image shared (« Ma soirée », the season card, the stories): Barlow Condensed
 * for the titles, the bibs and the board (the game direction), Geist for the text. When a file
 * cannot be read, an image is drawn with the default font rather than not at all.
 *
 * `options` goes into `ImageResponse`; `display` is the title family, absent with the default font.
 */
export async function loadCardFonts() {
  fonts ??= Promise.all(
    FONT_FILES.map(async ({ name, weight, file }) => ({
      name,
      data: await readFile(join(process.cwd(), file)),
      weight,
      style: "normal" as const,
    })),
  ).catch(() => []);
  const loaded = await fonts;
  return loaded.length > 0
    ? { options: { fonts: loaded }, display: CARD_DISPLAY_FONT }
    : { options: {}, display: undefined };
}
