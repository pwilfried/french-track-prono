import { describe, expect, it } from "vitest";

import { NEUTRAL_KIT, SINGLET_KITS, kitOf } from "./singlet-kits";

describe("kitOf", () => {
  it("dresses a French athlete in blue with a white and red band", () => {
    expect(kitOf("FRA")).toEqual({
      base: "#0055A4",
      stripe: "#FFFFFF",
      edge: "#EF4135",
      pattern: "band",
    });
  });

  it("reads the IOC code whatever its case and spaces", () => {
    expect(kitOf(" ken ")).toBe(SINGLET_KITS.KEN);
  });

  it("gives a neutral singlet to an unknown or missing country", () => {
    expect(kitOf("XYZ")).toBe(NEUTRAL_KIT);
    expect(kitOf("")).toBe(NEUTRAL_KIT);
    expect(kitOf(null)).toBe(NEUTRAL_KIT);
  });

  it("uses IOC codes and #RRGGBB colours only", () => {
    for (const [code, kit] of Object.entries(SINGLET_KITS)) {
      expect(code).toMatch(/^[A-Z]{3}$/);
      for (const colour of [kit.base, kit.stripe, kit.edge])
        expect(colour).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
});
