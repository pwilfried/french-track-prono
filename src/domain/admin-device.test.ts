import { describe, expect, it } from "vitest";

import { deviceFingerprint, isNewDevice } from "./admin-device";

const phone = { userAgent: "Mozilla/5.0 (iPhone)", platform: "iOS" };

describe("admin device", () => {
  it("gives the same fingerprint to the same device", async () => {
    expect(await deviceFingerprint(phone)).toBe(await deviceFingerprint({ ...phone }));
  });

  it("gives another fingerprint to another device and never shows the user-agent", async () => {
    const other = await deviceFingerprint({ userAgent: "Mozilla/5.0 (X11)", platform: "Linux" });
    const same = await deviceFingerprint(phone);
    expect(other).not.toBe(same);
    expect(same).toMatch(/^[0-9a-f]{64}$/);
  });

  it("raises nothing for a known device", async () => {
    const fingerprint = await deviceFingerprint(phone);
    expect(isNewDevice([fingerprint], fingerprint)).toBe(false);
  });

  it("raises an alert for a new device", async () => {
    expect(isNewDevice(["abc"], await deviceFingerprint(phone))).toBe(true);
  });
});
