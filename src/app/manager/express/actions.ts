"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { saveExpressTeam } from "@/application/manager-express-team";
import type { ExpressPick } from "@/domain/manager-express-team";
import { createSupabaseExpressTeamRepository } from "@/infra";

import { getCurrentUser, getSessionClient } from "../../session";

export type ExpressTeamState = { error?: ErrorCode };

/** The picks as sent ([{eventId, athleteId}], JSON), or null when they cannot be read. */
function parsePicks(data: FormData): ExpressPick[] | null {
  try {
    const picks = JSON.parse(String(data.get("picks") ?? "[]")) as unknown;
    if (!Array.isArray(picks) || picks.length > 10) return null;
    return picks.map((p: { eventId?: unknown; athleteId?: unknown }) => ({
      eventId: String(p.eventId),
      athleteId: String(p.athleteId),
    }));
  } catch {
    return null;
  }
}

/** The player validates their Manager express team (#2040), then sees it ready. */
export async function saveExpressTeamAction(
  _: ExpressTeamState,
  data: FormData,
): Promise<ExpressTeamState> {
  const id = String(data.get("id") ?? "");
  const picks = parsePicks(data);
  if (!picks) return { error: "EXPRESS_TEAM_EVENTS" };
  const user = await getCurrentUser();
  const teams = createSupabaseExpressTeamRepository(await getSessionClient(), user?.userId ?? null);
  try {
    await saveExpressTeam({ teams }).execute({
      id,
      picks,
      signedIn: user !== null,
      now: new Date(),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath(`/manager/express/${id}`);
  redirect(`/manager/express/${id}`);
}
