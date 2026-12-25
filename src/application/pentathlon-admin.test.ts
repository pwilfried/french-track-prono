import { describe, expect, it } from "vitest";

import { defaultPentathlon, type PentathlonDraft } from "@/domain/pentathlon";

import { UseCaseError } from "./errors";
import {
  getPentathlonForAdmin,
  getPentathlonState,
  PentathlonCheckError,
  publishPentathlon,
  savePentathlon,
  type AdminPentathlon,
  type PentathlonAdminRepository,
} from "./pentathlon-admin";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakePentathlons(): PentathlonAdminRepository & { saved: AdminPentathlon | null } {
  const repo = {
    saved: null as AdminPentathlon | null,
    async find() {
      return repo.saved && structuredClone(repo.saved);
    },
    async save(_: string, draft: PentathlonDraft) {
      if (repo.saved?.publishedAt) throw new UseCaseError("PENTATHLON_PUBLISHED");
      repo.saved = { ...structuredClone(draft), publishedAt: null, lockAt: null };
    },
    async publish() {
      if (!repo.saved) throw new UseCaseError("PENTATHLON_NOT_FOUND");
      repo.saved.publishedAt = "2027-08-01T10:00:00.000Z";
    },
  };
  return repo;
}

const proposed = defaultPentathlon("2027-09-11", {
  questions: [
    { label: "Combien de médailles pour la France ?" },
    { label: "Quel pays en tête des médailles ?" },
    { label: "Combien de records du monde ?" },
    { label: "Qui repart avec le plus de médailles ?" },
    { label: "Quelle famille offre sa première médaille à la France ?" },
  ],
  recordChoices: ["Aucun", "Un seul", "Deux", "Trois ou plus"],
});

describe("the championship pentathlon in the back-office", () => {
  it("proposes the five default questions while none was saved", async () => {
    // given no pentathlon for the championship
    const pentathlons = fakePentathlons();
    // when the admin opens its page
    const page = await getPentathlonForAdmin({ pentathlons }).execute({
      competitionSlug: "mondiaux-2027",
      proposed,
    });
    // then the proposed questions are shown, to create
    expect(page.state).toBe("new");
    expect(page.pentathlon.questions).toHaveLength(5);
  });

  it("saves a draft, then publishes what is on screen and reads it published", async () => {
    // given a saved draft
    const pentathlons = fakePentathlons();
    await savePentathlon({ pentathlons }).execute({
      competitionSlug: "mondiaux-2027",
      draft: proposed,
    });
    expect(await getPentathlonState({ pentathlons }).execute({ competitionSlug: "m" })).toBe(
      "draft",
    );
    // when the admin changes a question and publishes
    const edited = structuredClone(proposed);
    edited.questions[0]!.points = 1500;
    await publishPentathlon({ pentathlons }).execute({
      competitionSlug: "mondiaux-2027",
      draft: edited,
    });
    // then the change is kept and the pentathlon is published
    const page = await getPentathlonForAdmin({ pentathlons }).execute({
      competitionSlug: "mondiaux-2027",
      proposed,
    });
    expect(page.state).toBe("published");
    expect(page.pentathlon.questions[0]?.points).toBe(1500);
  });

  it("refuses to publish a question with a single choice, naming the question", async () => {
    // given a draft whose third question proposes one choice only
    const pentathlons = fakePentathlons();
    const draft = structuredClone(proposed);
    draft.questions[2]!.choices = ["Aucun"];
    // when the admin publishes it
    const publishing = publishPentathlon({ pentathlons }).execute({
      competitionSlug: "mondiaux-2027",
      draft,
    });
    // then it is refused with the question at fault, and nothing is saved
    await expect(publishing).rejects.toBeInstanceOf(PentathlonCheckError);
    await expect(publishing).rejects.toMatchObject({
      code: "PENTATHLON_CHOICES_INVALID",
      position: 3,
    });
    expect(pentathlons.saved).toBeNull();
  });

  it("refuses any change once published", async () => {
    const pentathlons = fakePentathlons();
    await publishPentathlon({ pentathlons }).execute({ competitionSlug: "m", draft: proposed });
    await expect(
      savePentathlon({ pentathlons }).execute({ competitionSlug: "m", draft: proposed }),
    ).rejects.toMatchObject({ code: "PENTATHLON_PUBLISHED" });
  });
});
