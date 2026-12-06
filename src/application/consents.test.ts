import { describe, expect, it } from "vitest";

import type { Acceptance, LegalText } from "@/domain/consent";

import {
  acceptLegalTexts,
  getMyConsents,
  lookUpPendingConsents,
  type ConsentRepository,
} from "./consents";
import { UseCaseError } from "./errors";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakeConsents(now: () => Date): ConsentRepository & { broken: boolean } {
  const rows: (Acceptance & { userId: string })[] = [];
  return {
    broken: false,
    async listMine(userId) {
      if (this.broken) throw new UseCaseError("CONSENTS_UNAVAILABLE");
      return rows
        .filter((r) => r.userId === userId)
        .map(({ text, version, acceptedAt }) => ({ text, version, acceptedAt }));
    },
    async accept(userId, texts) {
      for (const { text, version } of texts) {
        if (!rows.some((r) => r.userId === userId && r.text === text && r.version === version)) {
          rows.push({ userId, text, version, acceptedAt: now() });
        }
      }
    },
  };
}

const current = { terms: "2026-12-06", privacy: "2026-12-06" };
const setup = () => {
  let clock = new Date("2026-12-06T10:00:00Z");
  const consents = fakeConsents(() => clock);
  return {
    consents,
    tick: (iso: string) => (clock = new Date(iso)),
    accept: acceptLegalTexts({ consents, current }),
    mine: getMyConsents({ consents, current }),
    pending: lookUpPendingConsents({ consents, current }),
  };
};

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
}

describe("Consents", () => {
  it("refuses to record anything when the box is not ticked", async () => {
    const { accept, pending } = setup();

    expect(await codeOf(accept.execute({ userId: "u1", accepted: false }))).toBe(
      "TERMS_NOT_ACCEPTED",
    );
    expect(await pending.execute({ userId: "u1" })).toEqual(["terms", "privacy"]);
  });

  it("records the versions in force of both texts, with the date, once ticked", async () => {
    const { accept, mine, pending } = setup();

    await accept.execute({ userId: "u1", accepted: true });

    expect(await pending.execute({ userId: "u1" })).toEqual([]);
    expect(await mine.execute({ userId: "u1" })).toEqual({
      pending: [],
      texts: [
        {
          text: "terms",
          last: {
            text: "terms",
            version: "2026-12-06",
            acceptedAt: new Date("2026-12-06T10:00:00Z"),
          },
          upToDate: true,
        },
        {
          text: "privacy",
          last: {
            text: "privacy",
            version: "2026-12-06",
            acceptedAt: new Date("2026-12-06T10:00:00Z"),
          },
          upToDate: true,
        },
      ],
    });
  });

  it("asks a player who joined before the consents (no row) to accept once", async () => {
    const { accept, pending, mine } = setup();

    expect(await pending.execute({ userId: "old" })).toEqual(["terms", "privacy"]);
    const before = await mine.execute({ userId: "old" });
    expect(before.texts.map((t: { last: Acceptance | null }) => t.last)).toEqual([null, null]);

    await accept.execute({ userId: "old", accepted: true });
    expect(await pending.execute({ userId: "old" })).toEqual([]);
  });

  it("asks again only for the text whose version changed, and keeps the old acceptance", async () => {
    const { consents, accept, tick } = setup();
    await accept.execute({ userId: "u1", accepted: true });
    const next = { terms: "2027-03-01", privacy: "2026-12-06" };

    const pending = lookUpPendingConsents({ consents, current: next });
    expect(await pending.execute({ userId: "u1" })).toEqual(["terms" satisfies LegalText]);
    const before = await getMyConsents({ consents, current: next }).execute({ userId: "u1" });
    expect(before.texts.map((t) => t.upToDate)).toEqual([false, true]);

    tick("2027-03-02T08:00:00Z");
    await acceptLegalTexts({ consents, current: next }).execute({ userId: "u1", accepted: true });

    expect(await pending.execute({ userId: "u1" })).toEqual([]);
    expect((await consents.listMine("u1")).filter((a) => a.text === "terms")).toHaveLength(2);
  });

  it("lets the player through when the consents cannot be read, rather than block everyone", async () => {
    const { consents, pending } = setup();
    consents.broken = true;

    expect(await pending.execute({ userId: "u1" })).toBe("unavailable");
  });
});
