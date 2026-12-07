import { describe, expect, it } from "vitest";

import { adminAccess, FRESH_CODE_SECONDS, readSecondFactorCode } from "./admin-second-factor";

describe("adminAccess", () => {
  it("sends an admin without an authenticator app to the enrolment", () => {
    expect(adminAccess({ level: "aal1", enrolled: false, verifiedAt: null })).toBe("enroll");
  });

  it("asks an enrolled admin signed in with an e-mail code only for a code", () => {
    expect(adminAccess({ level: "aal1", enrolled: true, verifiedAt: null })).toBe("verify");
  });

  it("opens the back-office to an admin who passed the second factor", () => {
    expect(adminAccess({ level: "aal2", enrolled: true, verifiedAt: 1_000 })).toBe("open");
  });

  it("lets a sensitive action through with a code typed a moment ago", () => {
    const state = { level: "aal2", enrolled: true, verifiedAt: 1_000 } as const;
    expect(adminAccess(state, { now: 1_000 + FRESH_CODE_SECONDS })).toBe("open");
  });

  it("asks a fresh code for a sensitive action once the last one is too old", () => {
    const state = { level: "aal2", enrolled: true, verifiedAt: 1_000 } as const;
    expect(adminAccess(state, { now: 1_001 + FRESH_CODE_SECONDS })).toBe("verify");
  });

  it("asks a fresh code for a sensitive action when the time of the last one is unknown", () => {
    const state = { level: "aal2", enrolled: true, verifiedAt: null } as const;
    expect(adminAccess(state, { now: 1_000 })).toBe("verify");
  });
});

describe("readSecondFactorCode", () => {
  it("keeps the six digits of the authenticator app", () => {
    expect(readSecondFactorCode("123456")).toBe("123456");
  });

  it("drops the spaces the app shows in the middle of the code", () => {
    expect(readSecondFactorCode(" 123 456 ")).toBe("123456");
  });

  it.each(["", "12345", "1234567", "12a456", "x".repeat(500)])("rejects %j", (input) => {
    expect(readSecondFactorCode(input)).toBeNull();
  });
});
