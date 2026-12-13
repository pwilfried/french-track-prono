import { describe, expect, it } from "vitest";

import { renderSummary, summarize } from "../e2e/timings";

describe("e2e timings", () => {
  const timings = [
    { file: "e2e/a.spec.ts", ms: 1000, statements: 2 },
    { file: "e2e/b.spec.ts", ms: 9000, statements: 30 },
    { file: "e2e/a.spec.ts", ms: 2000, statements: 3 },
  ];

  it("adds the tests of a spec and puts the slowest spec first", () => {
    expect(summarize(timings).map((r) => [r.file, r.ms, r.statements])).toEqual([
      ["e2e/b.spec.ts", 9000, 30],
      ["e2e/a.spec.ts", 3000, 5],
    ]);
  });

  it("renders a table with a total", () => {
    const text = renderSummary(timings);
    expect(text).toContain("| e2e/b.spec.ts | 9 | 30 |");
    expect(text).toContain("| **Total** | **12** | **35** |");
  });
});
