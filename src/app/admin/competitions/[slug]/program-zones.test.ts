import { describe, expect, it } from "vitest";

import { searchZones, zoneOfCity } from "@/domain/program-time";
import { messages } from "@/app/messages.fr";

const zones = Intl.supportedValuesOf("timeZone");
const { cities } = messages.adminCompetitions.programPdf;

describe("the stadium's city by its French name", () => {
  it.each([
    ["Varsovie", "Europe/Warsaw"],
    ["Bruxelles", "Europe/Brussels"],
    ["Vienne", "Europe/Vienna"],
    ["Rome", "Europe/Rome"],
    ["Copenhague", "Europe/Copenhagen"],
    ["Moscou", "Europe/Moscow"],
    ["Singapour", "Asia/Singapore"],
  ])("finds %s and offers it for a competition there", (city, zone) => {
    expect(searchZones(zones, city, cities)).toContain(zone);
    expect(zoneOfCity(zones, city, cities)).toBe(zone);
  });

  it("leaves a city without a zone of its name to the admin", () => {
    expect(zoneOfCity(zones, "Toruń", cities)).toBe("");
  });
});
