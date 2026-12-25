import { describe, expect, it } from "vitest";

import { defaultNationalTeam, type NationalTeamRules } from "@/domain/national-team";

import { UseCaseError } from "./errors";
import {
  getNationalTeamForAdmin,
  getNationalTeamState,
  publishNationalTeam,
  saveNationalTeam,
  type AdminNationalTeam,
  type NationalTeamAdminRepository,
} from "./national-team-admin";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakeNationalTeams() {
  const repo = {
    saved: null as AdminNationalTeam | null,
    async find() {
      return { game: repo.saved && structuredClone(repo.saved), french: { women: 40, men: 33 } };
    },
    async save(_: string, rules: NationalTeamRules) {
      if (repo.saved?.publishedAt) throw new UseCaseError("NATIONAL_TEAM_PUBLISHED");
      repo.saved = { ...structuredClone(rules), publishedAt: null };
    },
    async publish() {
      if (!repo.saved) throw new UseCaseError("NATIONAL_TEAM_NOT_FOUND");
      repo.saved.publishedAt = "2027-06-20T10:00:00.000Z";
    },
  };
  return repo satisfies NationalTeamAdminRepository;
}

const competition = { competitionSlug: "mondiaux-2027" };
const startsOn = "2027-09-11";
const rules = (change: Partial<NationalTeamRules> = {}): NationalTeamRules => ({
  ...defaultNationalTeam(startsOn),
  lockAt: "2027-08-01T21:59:00.000Z",
  ...change,
});

describe("« Ma sélection » in the back-office", () => {
  it("proposes the default rules and an opening two months before, the lock left to the admin", async () => {
    // given no game for the championship
    const nationalTeams = fakeNationalTeams();
    // when the admin opens its page
    const page = await getNationalTeamForAdmin({ nationalTeams }).execute({
      ...competition,
      startsOn,
    });
    // then the proposed rules are shown, with the French athletes of the app
    expect(page.state).toBe("new");
    expect(page.game).toMatchObject({
      opensOn: "2027-07-11",
      lockAt: "",
      teamSize: 15,
      minPerGender: 5,
      finalPoints: [8, 7, 6, 5, 4, 3, 2, 1],
      publishedAt: null,
    });
    expect(page.french).toEqual({ women: 40, men: 33 });
  });

  it("saves a draft, then publishes what is on screen and refuses any change", async () => {
    // given a saved draft
    const nationalTeams = fakeNationalTeams();
    await saveNationalTeam({ nationalTeams }).execute({ ...competition, rules: rules() });
    expect(await getNationalTeamState({ nationalTeams }).execute(competition)).toBe("draft");
    // when the admin changes the team size and publishes
    await publishNationalTeam({ nationalTeams }).execute({
      ...competition,
      rules: rules({ teamSize: 12 }),
    });
    // then the change is kept, published, and nothing moves any more
    const page = await getNationalTeamForAdmin({ nationalTeams }).execute({
      ...competition,
      startsOn,
    });
    expect(page.state).toBe("published");
    expect(page.game.teamSize).toBe(12);
    await expect(
      saveNationalTeam({ nationalTeams }).execute({ ...competition, rules: rules() }),
    ).rejects.toMatchObject({ code: "NATIONAL_TEAM_PUBLISHED" });
  });

  it.each([
    [{ lockAt: "2027-06-01T10:00:00.000Z" }, "NATIONAL_TEAM_DATES_INVALID"],
    [{ minPerGender: 8 }, "NATIONAL_TEAM_GENDER_IMPOSSIBLE"],
    [{ selectionPoints: -1 }, "NATIONAL_TEAM_POINTS_INVALID"],
  ])("saves nothing when a rule does not hold: %o", async (change, code) => {
    const nationalTeams = fakeNationalTeams();
    await expect(
      publishNationalTeam({ nationalTeams }).execute({ ...competition, rules: rules(change) }),
    ).rejects.toMatchObject({ code });
    expect(nationalTeams.saved).toBeNull();
  });
});
