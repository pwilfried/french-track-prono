import { execFileSync } from "node:child_process";

import { describe, expect, it } from "vitest";

const label = (...names: string[]) => names.map((name) => ({ name }));

/** Runs claude_busy (ci/agents/lib.sh) on open issues and open PRs. */
function busy(issues: unknown[], prs: unknown[]) {
  return execFileSync(
    "bash",
    [
      "-c",
      '. ci/agents/lib.sh && claude_busy "$1" "$2"',
      "busy",
      JSON.stringify(issues),
      JSON.stringify(prs),
    ],
    { encoding: "utf8" },
  ).trim();
}

describe("claude_busy (ci/agents/lib.sh)", () => {
  it("counts an issue given to Claude that no open PR handles", () => {
    expect(busy([{ number: 10, labels: label("agent:claude") }], [])).toBe("1");
  });

  it("does not count an issue an open PR closes", () => {
    expect(
      busy([{ number: 10, labels: label("agent:claude") }], [{ body: "Closes #10", labels: [] }]),
    ).toBe("0");
  });

  it("does not count an issue an open PR is only part of (#1632: #1617 and PR #1730)", () => {
    expect(
      busy(
        [{ number: 1617, labels: label("agent:claude") }],
        [{ body: "Part of #1617\n\nRESTE À FAIRE : stories", labels: [] }],
      ),
    ).toBe("0");
  });

  it("does not count an issue waiting for an answer that no run works on (#1632: #1618)", () => {
    expect(busy([{ number: 1618, labels: label("agent:claude", "agent:needs-answer") }], [])).toBe(
      "0",
    );
  });

  it("counts an issue waiting for an answer while a run works on it", () => {
    expect(
      busy(
        [
          {
            number: 1618,
            labels: label("agent:claude", "agent:needs-answer", "agent:working-claude"),
          },
        ],
        [],
      ),
    ).toBe("1");
  });

  it("counts a PR Claude is fixing", () => {
    expect(busy([], [{ body: "Part of #1617", labels: label("agent:working-claude") }])).toBe("1");
  });
});
