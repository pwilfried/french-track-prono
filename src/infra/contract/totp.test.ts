import { describe, expect, it } from "vitest";

import { totpCode } from "./totp";

// RFC 6238, appendix B: key "12345678901234567890" (base32 below), SHA-1, last six digits.
const RFC_KEY = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("totpCode", () => {
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("gives the code of the RFC test vector at %i s", (seconds, code) => {
    expect(totpCode(RFC_KEY, seconds * 1000)).toBe(code);
  });
});
