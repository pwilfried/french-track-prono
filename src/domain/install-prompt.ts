/**
 * How this device can put the app on its home screen: the browser's own prompt (Chrome, Edge,
 * Android), the iPhone share menu, or not at all from an in-app browser, which must first open the
 * link in a real browser.
 */
export type InstallWay = "browser" | "ios" | "in-app";

// ponytail: known app tokens only; add one when another app's in-app browser shows up.
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|Snapchat|LinkedInApp/i;
// ponytail: iPadOS Safari sends a desktop user agent and is treated as a regular browser.
const IOS = /iPhone|iPad|iPod/;

/** Null when the app already runs from the home screen. */
export function installWay(device: { userAgent: string; standalone: boolean }): InstallWay | null {
  if (device.standalone) return null;
  if (IN_APP.test(device.userAgent)) return "in-app";
  if (IOS.test(device.userAgent)) return "ios";
  return "browser";
}

/** An iPhone takes web push only from the home-screen app, whatever browser shows the page. */
export const isIPhone = (userAgent: string) => IOS.test(userAgent);

/** The three moments that offer the install (#2597). */
export type InstallOffer = "home" | "podium" | "reminders";

/** What the device remembers of the offers; it never leaves the device. */
export type InstallMemory = {
  /** « C'est déjà fait ». */
  done: boolean;
  /** « Plus tard » or the cross, and when the last one was. */
  refusals: number;
  refusedAt: number | null;
  podiumSheetShown: boolean;
};

export const NO_INSTALL_MEMORY: InstallMemory = {
  done: false,
  refusals: 0,
  refusedAt: null,
  podiumSheetShown: false,
};

const COMEBACK_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_COMEBACKS = 3;

/**
 * Whether this moment may offer the install: never from the home screen nor after « C'est déjà
 * fait », and one offer per visit. The home card comes back 14 days after a refusal, three times
 * at most; the podium sheet opens once per device.
 */
export function offersInstall(
  moment: InstallOffer,
  state: {
    way: InstallWay | null;
    memory: InstallMemory;
    offeredThisVisit: InstallOffer | null;
    now: number;
  },
): boolean {
  const { way, memory, offeredThisVisit, now } = state;
  if (!way || memory.done) return false;
  if (offeredThisVisit && offeredThisVisit !== moment) return false;
  if (moment === "podium") return !memory.podiumSheetShown;
  if (moment === "reminders" || memory.refusedAt === null) return true;
  return memory.refusals <= MAX_COMEBACKS && now - memory.refusedAt >= COMEBACK_MS;
}

export function refuseInstall(memory: InstallMemory, now: number): InstallMemory {
  return { ...memory, refusals: memory.refusals + 1, refusedAt: now };
}
