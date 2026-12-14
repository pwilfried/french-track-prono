import { describe, expect, it } from "vitest";

import { BAND_ORDER } from "./band";
import { managerFamilyAnimal } from "./manager-band";
import { MANAGER_FAMILIES } from "./manager-rules";

describe("managerFamilyAnimal", () => {
  it("gives each Manager family its own animal of the band", () => {
    const animals = MANAGER_FAMILIES.map(managerFamilyAnimal);
    expect(new Set(animals).size).toBe(MANAGER_FAMILIES.length);
    for (const animal of animals) expect(BAND_ORDER).toContain(animal);
  });

  it("maps the sprint to the cheetah and the throws to the bear", () => {
    expect(managerFamilyAnimal("sprint")).toBe("guepard");
    expect(managerFamilyAnimal("throws")).toBe("ours");
  });
});
