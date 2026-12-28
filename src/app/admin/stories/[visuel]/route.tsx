import { UseCaseError } from "@/application/errors";
import { getEveningStory } from "@/application/evening-story";
import { requireAdmin } from "@/application/require-admin";
import { STORY_VISUALS } from "@/domain/evening-story";
import { createSupabaseEveningStoryReader, createSupabaseProfileRepository } from "@/infra";

import { getSessionClient, getVerifiedUser } from "../../../session";
import { shareSite } from "../../../share-site";
import { secondFactorAccess } from "../../guard";
import { STORY_HEADERS, storyImage } from "../story-images";

/** An answer without an image, hence without a figure; never kept either. */
const nothing = (status: 404 | 503) => new Response(null, { status, headers: STORY_HEADERS });

/**
 * One image of an evening (#2620): `/admin/stories/<visual>?competition=<slug>&jour=<day>`, and
 * `&finale=<event id>` to choose the final. For an admin who passed the second factor; anyone
 * else gets the not-found answer, as on every back-office address.
 */
export async function GET(request: Request, { params }: { params: Promise<{ visuel: string }> }) {
  const user = await getVerifiedUser();
  if (!user) return nothing(404);
  const client = await getSessionClient();
  try {
    await requireAdmin({ profiles: createSupabaseProfileRepository(client) }).execute({
      userId: user.userId,
    });
    if ((await secondFactorAccess(client, false)) !== "open") return nothing(404);

    const { visuel } = await params;
    const visual = STORY_VISUALS.find((v) => v === visuel);
    const query = new URL(request.url).searchParams;
    const competitionSlug = query.get("competition");
    const day = query.get("jour");
    if (!visual || !competitionSlug || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      return nothing(404);
    }
    const story = await getEveningStory({
      story: createSupabaseEveningStoryReader(client),
    }).execute({ competitionSlug, day });
    const image = await storyImage(visual, {
      story,
      day,
      eventId: query.get("finale") ?? undefined,
      site: shareSite(),
    });
    return image ?? nothing(404);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return nothing(error.code === "STORY_UNAVAILABLE" ? 503 : 404);
  }
}
