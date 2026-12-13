import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Pictographs, dingbats, flags and the emoji variation selector (decision of 12 Dec 2026).
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

describe("the profile components", () => {
  it.each(
    readdirSync(__dirname).filter((file) => file.endsWith(".tsx") && !file.includes(".stories.")),
  )("draw %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, file), "utf8")).not.toMatch(EMOJI);
  });
});
