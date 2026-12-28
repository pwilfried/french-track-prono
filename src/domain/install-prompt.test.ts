import { describe, expect, it } from "vitest";

import {
  installWay,
  isIPhone,
  type InstallMemory,
  NO_INSTALL_MEMORY,
  offersInstall,
  refuseInstall,
} from "./install-prompt";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  instagramIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; fr_FR; fr; scale=3.00; 1179x2556; 658245390)",
  instagramAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 Instagram 357.0.0.25.101 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; fr_FR; 658245390)",
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.40.103;FBBV/650000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBCR/;FBID/phone;FBLC/fr_FR;FBOP/5]",
  tiktokAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 trill_370104 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/37.1.4 ByteLocale/fr ByteFullLocale/fr Region/FR BytedanceWebview/d8a21c6",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  desktopChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("installWay", () => {
  it("guides iPhone players through the share menu, in Safari as in Chrome", () => {
    expect(installWay({ userAgent: UA.iphoneSafari, standalone: false })).toBe("ios");
    expect(installWay({ userAgent: UA.iphoneChrome, standalone: false })).toBe("ios");
  });

  it("sends players of an in-app browser to their real browser first", () => {
    expect(installWay({ userAgent: UA.instagramIos, standalone: false })).toBe("in-app");
    expect(installWay({ userAgent: UA.instagramAndroid, standalone: false })).toBe("in-app");
    expect(installWay({ userAgent: UA.facebookIos, standalone: false })).toBe("in-app");
    expect(installWay({ userAgent: UA.tiktokAndroid, standalone: false })).toBe("in-app");
  });

  it("leaves the other browsers to their own install prompt", () => {
    expect(installWay({ userAgent: UA.androidChrome, standalone: false })).toBe("browser");
    expect(installWay({ userAgent: UA.desktopChrome, standalone: false })).toBe("browser");
  });

  it("offers nothing once the app is installed", () => {
    expect(installWay({ userAgent: UA.iphoneSafari, standalone: true })).toBeNull();
    expect(installWay({ userAgent: UA.androidChrome, standalone: true })).toBeNull();
  });
});

describe("isIPhone", () => {
  it("knows an iPhone, in Safari or inside another app", () => {
    expect(isIPhone(UA.iphoneSafari)).toBe(true);
    expect(isIPhone(`${UA.iphoneSafari} Instagram 357.0.0.25.101`)).toBe(true);
    expect(isIPhone("Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0 Mobile")).toBe(false);
  });
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 28);
const state = (memory: Partial<InstallMemory> = {}) => ({
  way: "ios" as const,
  memory: { ...NO_INSTALL_MEMORY, ...memory },
  offeredThisVisit: null,
  now: NOW,
});
const MOMENTS = ["home", "podium", "reminders"] as const;

describe("offersInstall", () => {
  it.each(MOMENTS)("offers at %s on a device that never heard of the install", (moment) => {
    expect(offersInstall(moment, state())).toBe(true);
  });

  it.each(MOMENTS)("never offers at %s when the app runs from the home screen", (moment) => {
    expect(offersInstall(moment, { ...state(), way: null })).toBe(false);
  });

  it.each(MOMENTS)("never offers at %s once the player said it is done", (moment) => {
    expect(offersInstall(moment, state({ done: true }))).toBe(false);
  });

  it("makes one offer per visit, whatever the screen", () => {
    const offered = { ...state(), offeredThisVisit: "home" as const };
    expect(offersInstall("home", offered)).toBe(true);
    expect(offersInstall("podium", offered)).toBe(false);
    expect(offersInstall("reminders", offered)).toBe(false);
  });

  it("brings the home card back 14 days after « Plus tard »", () => {
    const refusedAt = (days: number) => state({ refusals: 1, refusedAt: NOW - days * DAY });
    expect(offersInstall("home", refusedAt(13))).toBe(false);
    expect(offersInstall("home", refusedAt(14))).toBe(true);
  });

  it("brings the home card back three times at most", () => {
    const refused = (refusals: number) => state({ refusals, refusedAt: NOW - 15 * DAY });
    expect(offersInstall("home", refused(3))).toBe(true);
    expect(offersInstall("home", refused(4))).toBe(false);
  });

  it("opens the podium sheet once per device", () => {
    expect(offersInstall("podium", state({ podiumSheetShown: true }))).toBe(false);
    expect(offersInstall("home", state({ podiumSheetShown: true }))).toBe(true);
  });
});

describe("refuseInstall", () => {
  it("counts the refusal and dates it", () => {
    expect(refuseInstall({ ...NO_INSTALL_MEMORY, refusals: 1 }, NOW)).toEqual({
      ...NO_INSTALL_MEMORY,
      refusals: 2,
      refusedAt: NOW,
    });
  });
});
