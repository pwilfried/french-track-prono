/**
 * The back-office asks for a second factor (#1296): a code from an authenticator app (TOTP), on
 * top of the e-mail code. A session that passed it is at assurance level `aal2`.
 */
export type SecondFactorState = {
  /** Assurance level of the session: `aal1` after the e-mail code, `aal2` after the app's code. */
  level: "aal1" | "aal2";
  /** The admin has an authenticator app set up (a verified factor). */
  enrolled: boolean;
  /** When the last app code was typed, in seconds since the epoch; null if unknown. */
  verifiedAt: number | null;
};

/** `open`: the back-office; `enroll`: set up an app first; `verify`: type a code from it. */
export type AdminAccess = "open" | "enroll" | "verify";

/** A sensitive action (adding or removing an admin) needs a code typed within this delay. */
export const FRESH_CODE_SECONDS = 5 * 60;

/**
 * Where an admin goes. With `fresh` (a sensitive action), an `aal2` session also needs a code
 * typed less than FRESH_CODE_SECONDS ago.
 */
export function adminAccess(state: SecondFactorState, fresh?: { now: number }): AdminAccess {
  if (state.level !== "aal2") return state.enrolled ? "verify" : "enroll";
  if (!fresh) return "open";
  if (state.verifiedAt === null) return "verify";
  return fresh.now - state.verifiedAt <= FRESH_CODE_SECONDS ? "open" : "verify";
}

/** The six digits typed by the admin (spaces dropped), or null when it cannot be a code. */
export function readSecondFactorCode(input: string): string | null {
  if (input.length > 20) return null;
  const code = input.replace(/\s/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}
