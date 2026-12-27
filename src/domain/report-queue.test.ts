import { describe, expect, it } from "vitest";

import { reportDecisions, type ReportAuthor } from "./report-queue";

const author = (changes: Partial<ReportAuthor> = {}): ReportAuthor => ({
  isAdmin: false,
  suspended: false,
  provisional: false,
  warnings: 0,
  suspensions: 0,
  ...changes,
});

describe("what the queue proposes for a report", () => {
  it("proposes a warning first for a player never sanctioned", () => {
    expect(reportDecisions("message", author())).toEqual(["warn", "suspend", "dismiss"]);
    expect(reportDecisions("league", author())).toEqual(["warn", "suspend", "dismiss"]);
  });

  it("proposes a suspension first to a repeat offender", () => {
    const again = ["suspend", "warn", "dismiss"];
    expect(reportDecisions("emoji", author({ warnings: 1 }))).toEqual(again);
    expect(reportDecisions("league", author({ suspensions: 1 }))).toEqual(again);
  });

  it("only warns a player already suspended", () => {
    expect(reportDecisions("message", author({ suspensions: 1, suspended: true }))).toEqual([
      "warn",
      "dismiss",
    ]);
  });

  it("replaces a pseudo with a warning, whatever the history", () => {
    expect(reportDecisions("pseudo", author())).toEqual(["warn", "dismiss"]);
    expect(reportDecisions("pseudo", author({ warnings: 3 }))).toEqual(["warn", "dismiss"]);
  });

  it("never replaces the pseudo the team gave", () => {
    expect(reportDecisions("pseudo", author({ provisional: true }))).toEqual(["dismiss"]);
  });

  it("never sanctions an admin: only what is reported changes", () => {
    const admin = author({ isAdmin: true });
    expect(reportDecisions("league", admin)).toEqual(["content", "dismiss"]);
    expect(reportDecisions("pseudo", admin)).toEqual(["dismiss"]);
  });
});
