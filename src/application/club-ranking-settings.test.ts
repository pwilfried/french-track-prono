import { describe, expect, it } from "vitest";

import {
  getClubMinPlayers,
  setClubMinPlayers,
  type ClubRankingSettingsRepository,
} from "./club-ranking-settings";
import { UseCaseError } from "./errors";

/** A fake with the rules of the database: only an admin sets the minimum, each change is logged. */
function createInMemoryClubRankingSettingsStore(fixture: { admins: string[] }) {
  let minPlayers = 3;
  const log: { adminId: string; from: number; to: number }[] = [];
  return {
    log: () => structuredClone(log),
    session(userId: string | null): ClubRankingSettingsRepository {
      return {
        minPlayers: async () => minPlayers,
        async setMinPlayers(next) {
          if (!userId || !fixture.admins.includes(userId)) throw new UseCaseError("NOT_ADMIN");
          log.push({ adminId: userId, from: minPlayers, to: next });
          minPlayers = next;
        },
      };
    },
  };
}

describe("club ranking minimum", () => {
  it("is 3 players until an admin changes it", async () => {
    const store = createInMemoryClubRankingSettingsStore({ admins: ["adm"] });

    expect(await getClubMinPlayers({ clubSettings: store.session(null) }).execute()).toBe(3);
  });

  it("rejects a minimum outside 2 to 10 or not whole", async () => {
    const store = createInMemoryClubRankingSettingsStore({ admins: ["adm"] });
    const clubSettings = store.session("adm");

    for (const minPlayers of [1, 11, 2.5, Number.NaN]) {
      await expect(setClubMinPlayers({ clubSettings }).execute({ minPlayers })).rejects.toEqual(
        new UseCaseError("CLUB_MIN_PLAYERS_INVALID"),
      );
    }
    expect(store.log()).toEqual([]);
  });

  it("logs the change of an admin and refuses a player", async () => {
    const store = createInMemoryClubRankingSettingsStore({ admins: ["adm"] });

    await setClubMinPlayers({ clubSettings: store.session("adm") }).execute({ minPlayers: 4 });
    await expect(
      setClubMinPlayers({ clubSettings: store.session("ana") }).execute({ minPlayers: 8 }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));

    expect(store.log()).toEqual([{ adminId: "adm", from: 3, to: 4 }]);
  });
});
