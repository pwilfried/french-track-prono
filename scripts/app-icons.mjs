// Draws the home-screen icons (a close-up of the hare on the track), the link preview picture (the
// hare above the FrenchTrack wordmark) and the favicons, from the hare
// (src/components/brand/hare-art.ts) and the wordmark (public/brand/frenchtrack-light.png).
// Run after changing either: node scripts/app-icons.mjs (docs/DESIGN.md, "Icône de l'appli").
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

import { HARE_COLORS, HARE_VIEW_BOX, hareSvg } from "../src/components/brand/hare-art.ts";

const ROOT = join(import.meta.dirname, "..");
const CREAM = "#fdfbf5";
const NIGHT = HARE_COLORS.outline;
const TARTAN = "#c24a33";
const CANVAS = 512;

const wordmark = readFileSync(join(ROOT, "public/brand/frenchtrack-light.png"));
const WORDMARK_RATIO = 272 / 315; // width / height of the wordmark picture

/** The viewBox of a hare variant as numbers. */
function hareBox(variant) {
  const [x, y, width, height] = HARE_VIEW_BOX[variant].split(" ").map(Number);
  return { x, y, width, height };
}

/** The hare as a nested <svg> placed at the given rectangle. */
function placedHare(x, y, width, height) {
  return hareSvg("full").replace(
    "<svg ",
    `<svg x="${x}" y="${y}" width="${width}" height="${height}" `,
  );
}

function squareSvg(background, content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}"><rect width="100%" height="100%" fill="${background}"/>${content}</svg>`;
}

/**
 * The front half of the hare running on the track at night, full bleed, no text. The framing is
 * the chosen drawing's (boards/2601/version-A.svg): the hare scaled 6.7 times and shifted. `zoom`
 * shrinks it around the centre for the maskable icon, whose launcher may crop anything outside the
 * central circle of 80 %; the sky and the track still fill the square.
 */
function closeUpSvg(zoom) {
  const scale = 6.7;
  const shift = { x: -264, y: 28 };
  const zoomed = (value) => CANVAS / 2 + (value - CANVAS / 2) * zoom;
  const box = hareBox("full");
  const hare = placedHare(
    zoomed(box.x * scale + shift.x),
    zoomed(box.y * scale + shift.y),
    box.width * scale * zoom,
    box.height * scale * zoom,
  );
  const band = (y, height, fill) =>
    `<rect y="${zoomed(y)}" width="${CANVAS}" height="${height}" fill="${fill}"/>`;
  const track =
    band(352, CANVAS, TARTAN) + band(346, 13 * zoom, "#fff") + band(446, 13 * zoom, "#fff");
  return squareSvg(NIGHT, track + hare);
}

/** The hare above « FRENCH TRACK » on a cream square: the picture of a shared link. */
function namedSvg() {
  const height = CANVAS * 0.9;
  const hareHeight = height * 0.52;
  const gap = height * 0.02;
  const wordHeight = height - hareHeight - gap;
  const box = hareBox("full");
  const hareWidth = hareHeight * (box.width / box.height);
  const wordWidth = wordHeight * WORDMARK_RATIO;
  const top = (CANVAS - height) / 2;
  const hare = placedHare((CANVAS - hareWidth) / 2, top, hareWidth, hareHeight);
  const word = `<image x="${(CANVAS - wordWidth) / 2}" y="${top + hareHeight + gap}" width="${wordWidth}" height="${wordHeight}" href="data:image/png;base64,${wordmark.toString("base64")}"/>`;
  return squareSvg(CREAM, hare + word);
}

/** The hare's head on a transparent background, for the browser tab. */
function faviconSvg() {
  return hareSvg("head").replace("<svg ", `<svg width="${CANVAS}" height="${CANVAS}" `);
}

async function png(svg, size) {
  return sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toBuffer();
}

/** A home-screen icon: no alpha channel, the phone rounds the corners. */
async function opaquePng(svg, size) {
  return sharp(await png(svg, size))
    .removeAlpha()
    .png()
    .toBuffer();
}

/** A .ico holding PNG images (Windows Vista and every current browser read them). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

const icon = closeUpSvg(1);
const maskable = closeUpSvg(0.8);
const favicon = faviconSvg();
const out = (name) => join(ROOT, "public", name);

writeFileSync(out("icons/icon-512.png"), await opaquePng(icon, 512));
writeFileSync(out("icons/icon-192.png"), await opaquePng(icon, 192));
writeFileSync(out("icons/apple-touch-icon.png"), await opaquePng(icon, 180));
writeFileSync(out("icons/icon-maskable-512.png"), await opaquePng(maskable, 512));
writeFileSync(out("icons/link-preview.png"), await png(namedSvg(), 512));
const favicons = [];
for (const size of [32, 16]) {
  const data = await png(favicon, size);
  writeFileSync(out(`icons/favicon-${size}.png`), data);
  favicons.push({ size, data });
}
writeFileSync(out("favicon.ico"), ico(favicons));
