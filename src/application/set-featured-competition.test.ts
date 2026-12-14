import { describe, expect, it } from "vitest";

import type { CompetitionAdminRepository } from "./create-competition";
import { UseCaseError } from "./errors";
import { setFeaturedCompetition } from "./list-competitions";

/** Only `setFeatured` matters here: a store that knows alpha and beta. */
const given = (isAdmin: boolean) => {
  let forced: string | null = null;
  const competitions = {
    setFeatured: async (slug: string | null) => {
      if (!isAdmin) return "not_admin" as const;
      if (slug !== null && !["alpha", "beta"].includes(slug)) return "unknown" as const;
      forced = slug;
      return "saved" as const;
    },
  } as unknown as CompetitionAdminRepository;
  return { competitions, forced: () => forced };
};

describe("setFeaturedCompetition", () => {
  it("forces one competition, then replaces it, then lets it go", async () => {
    const { competitions, forced } = given(true);
    const run = (slug: string | null) => setFeaturedCompetition({ competitions }).execute({ slug });

    await run("alpha");
    expect(forced()).toBe("alpha");
    await run("beta");
    expect(forced()).toBe("beta");
    await run(null);
    expect(forced()).toBeNull();
  });

  it("refuses a player and an unknown competition", async () => {
    await expect(
      setFeaturedCompetition({ competitions: given(false).competitions }).execute({
        slug: "alpha",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(
      setFeaturedCompetition({ competitions: given(true).competitions }).execute({ slug: "nope" }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_NOT_FOUND"));
  });
});
