/**
 * Admin sign-in from a new device (#1298). A device is a non-reversible fingerprint of the
 * user-agent and platform; the IP address is never kept. A device never seen for this admin raises
 * an alert.
 */

/** What the browser says about itself. */
export type DeviceHints = { userAgent: string; platform: string };

/** SHA-256 (hex) of the user-agent and platform: the same browser gives the same value. */
export async function deviceFingerprint(hints: DeviceHints): Promise<string> {
  const text = `${hints.userAgent.slice(0, 500)}|${hints.platform.slice(0, 100)}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** True when this admin has never signed in from this device. */
export function isNewDevice(known: readonly string[], fingerprint: string): boolean {
  return !known.includes(fingerprint);
}
