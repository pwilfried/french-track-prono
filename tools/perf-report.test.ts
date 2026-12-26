import { describe, expect, it } from "vitest";

import {
  median,
  renderColdTable,
  renderTable,
  slowest,
  type ColdResult,
  type PageResult,
} from "../perf/report";

const page = (name: string, normal: number, slow: number, requests: number | null): PageResult => ({
  name,
  path: `/${name}`,
  normal: { ttfb: normal / 2, content: normal, hydrated: normal + 100 },
  slow: { ttfb: slow / 2, content: slow, hydrated: slow + 100 },
  requests,
});

describe("perf report", () => {
  it("puts the first visit after a quiet time next to the usual ones, with who saw it", () => {
    const cold: ColdResult = {
      name: "home",
      path: "/home",
      first: { ttfb: 25, content: 2400, hydrated: 2000 },
      warm: { ttfb: 15, content: 1200, hydrated: 900 },
      viewer: "player",
      requestId: "abc-1-2",
    };
    const rows = renderColdTable([cold, { ...cold, viewer: "visitor", requestId: null }]);
    expect(rows.split("\n").slice(2)).toEqual([
      "| home (`/home`) | joueur | 2400 | 2000 | 1200 | 900 | abc-1-2 |",
      "| home (`/home`) | visiteur | 2400 | 2000 | 1200 | 900 | n/d |",
    ]);
  });

  it("takes the middle value of an odd list and the mean of the two middle ones otherwise", () => {
    expect(median([300, 100, 200])).toBe(200);
    expect(median([400, 100, 200, 300])).toBe(250);
    expect(median([])).toBeNull();
  });

  it("names the slowest pages by their time on the slow phone", () => {
    const pages = [page("a", 500, 2000, 3), page("b", 900, 1500, 4), page("c", 300, 4000, 9)];
    expect(slowest(pages, 2).map((p) => p.name)).toEqual(["c", "a"]);
  });

  it("renders one row per page, in milliseconds, with n/d for an unknown count", () => {
    const table = renderTable([page("home", 800, 2400, null)]);
    expect(table.split("\n")).toEqual([
      "| Page | TTFB | Contenu | Interactive | TTFB lent | Contenu lent | Interactive lent | Requêtes |",
      "|---|---:|---:|---:|---:|---:|---:|---:|",
      "| home (`/home`) | 400 | 800 | 900 | 1200 | 2400 | 2500 | n/d |",
    ]);
  });
});
