import { describe, expect, it } from "vitest";

import { contrastRatio } from "./contrast";

describe("contrastRatio", () => {
  it("measures the WCAG contrast of two colours", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#084595", "#084595")).toBe(1);
  });

  it("does not depend on the order of the colours", () => {
    expect(contrastRatio("#E03020", "#FFFFFF")).toBeCloseTo(contrastRatio("#FFFFFF", "#E03020"));
  });
});
