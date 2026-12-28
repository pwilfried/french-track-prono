import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

// The home-screen icons drawn by scripts/app-icons.mjs, read back pixel by pixel.

const NIGHT = "#052b5c";
const TARTAN = "#c24a33";
const RED = "#e03020";

async function pixels(name: string) {
  const file = join(process.cwd(), "public/icons", name);
  const { hasAlpha } = await sharp(file).metadata();
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => {
    const i = (y * info.width + x) * 4;
    return `#${data.subarray(i, i + 3).toString("hex")}`;
  };
  return { width: info.width, height: info.height, hasAlpha, at };
}

describe("home-screen icons", () => {
  it.each([
    ["icon-512.png", 512],
    ["icon-192.png", 192],
    ["apple-touch-icon.png", 180],
    ["icon-maskable-512.png", 512],
  ])("draws %s as an opaque square, night sky above the tartan", async (name, size) => {
    const icon = await pixels(name);

    expect([icon.width, icon.height, icon.hasAlpha]).toEqual([size, size, false]);
    expect(icon.at(0, 0)).toBe(NIGHT);
    expect(icon.at(size - 1, 0)).toBe(NIGHT);
    expect(icon.at(size - 1, size - 1)).toBe(TARTAN);
  });

  it("keeps the ears and the headband of the maskable icon inside the central circle", async () => {
    const icon = await pixels("icon-maskable-512.png");
    const outside: string[] = [];
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        if (Math.hypot(x - 256, y - 256) <= 0.4 * 512) continue;
        const colour = icon.at(x, y);
        // Above the body (y < 200) only the sky may show; the red is the headband's alone.
        if (colour === RED || (y < 200 && colour !== NIGHT)) outside.push(`${x},${y}`);
      }
    }

    expect(outside).toEqual([]);
  });
});
