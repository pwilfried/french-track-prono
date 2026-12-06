import { describe, expect, it } from "vitest";

import { DEFAULT_CUTOVER, type SeasonCutover } from "@/domain/season";

import { UseCaseError } from "./errors";
import { getSeasonCutover, setSeasonCutover, type SeasonRepository } from "./season";

/** A fake of the season port: one cutover, set by admins only, each change logged. */
function createSeasonStore({ admins }: { admins: string[] }) {
  let cutover = DEFAULT_CUTOVER;
  const log: { adminId: string; from: SeasonCutover; to: SeasonCutover }[] = [];
  return {
    log: () => log,
    session: (userId: string): SeasonRepository => ({
      async cutover() {
        return cutover;
      },
      async setCutover(next) {
        if (!admins.includes(userId)) throw new UseCaseError("NOT_ADMIN");
        log.push({ adminId: userId, from: cutover, to: next });
        cutover = next;
      },
    }),
  };
}

describe("the cutover of the season (#1225)", () => {
  it("starts every season on 1 October until an admin moves it", async () => {
    // Given a game where nobody set the cutover
    const store = createSeasonStore({ admins: ["adm"] });

    // When a player reads it
    const cutover = await getSeasonCutover({ seasons: store.session("ana") }).execute();

    // Then it is 1 October
    expect(cutover).toEqual(DEFAULT_CUTOVER);
  });

  it("moves the cutover for every player when an admin sets it, with a line in the log", async () => {
    // Given an admin
    const store = createSeasonStore({ admins: ["adm"] });

    // When they move the cutover to 1 November
    await setSeasonCutover({ seasons: store.session("adm") }).execute({ month: 11, day: 1 });

    // Then players read it, and the admin log keeps the change
    expect(await getSeasonCutover({ seasons: store.session("ana") }).execute()).toEqual({
      month: 11,
      day: 1,
    });
    expect(store.log()).toEqual([
      { adminId: "adm", from: DEFAULT_CUTOVER, to: { month: 11, day: 1 } },
    ]);
  });

  it("refuses a day that does not exist, and a player", async () => {
    const store = createSeasonStore({ admins: ["adm"] });

    await expect(
      setSeasonCutover({ seasons: store.session("adm") }).execute({ month: 9, day: 31 }),
    ).rejects.toEqual(new UseCaseError("SEASON_CUTOVER_INVALID"));
    await expect(
      setSeasonCutover({ seasons: store.session("ana") }).execute({ month: 11, day: 1 }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    expect(store.log()).toEqual([]);
  });
});

describe("reading the cutover (#1225)", () => {
  it("falls back on 1 October when the cutover cannot be read", async () => {
    const seasons: SeasonRepository = {
      cutover: () => Promise.reject(new UseCaseError("SEASON_UNAVAILABLE")),
      setCutover: () => Promise.resolve(),
    };

    expect(await getSeasonCutover({ seasons }).execute()).toEqual(DEFAULT_CUTOVER);
  });
});
