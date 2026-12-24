"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { setSeasonCutover } from "@/application/season";
import { awardSeasonTrophies } from "@/application/trophies";
import {
  createSupabaseGameMomentRepository,
  createSupabaseRankingRepository,
  createSupabaseSeasonRepository,
  createSupabaseTrophyRepository,
} from "@/infra";

import { currentCompetitionDay } from "../../competition";
import { formText } from "../../form-data";
import { adminOnly } from "../guard";

export type CutoverState = { error?: ErrorCode; saved?: { month: number; day: number } };
export type AwardState = {
  error?: ErrorCode;
  awarded?: { season: number; count: number; fresh: number };
};

/**
 * Draws the trophies of a season again (#822), by hand: the daily draw does it too (#1134). They
 * replace the previous ones; only the fresh ones are announced.
 */
export async function awardTrophiesAction(_: AwardState, data: FormData): Promise<AwardState> {
  const { client } = await adminOnly();
  const season = Number(formText(data, "season"));
  if (!Number.isInteger(season) || season < 2000 || season > 2100) {
    return { error: "TROPHIES_UNAVAILABLE" };
  }
  try {
    const { trophies, fresh } = await awardSeasonTrophies({
      trophies: createSupabaseTrophyRepository(client),
      ranking: createSupabaseRankingRepository(client),
      seasons: createSupabaseSeasonRepository(client),
      today: currentCompetitionDay,
      gameMoments: createSupabaseGameMomentRepository(client),
    }).execute({ season });
    revalidatePath("/profil");
    revalidatePath("/communaute");
    return { awarded: { season, count: trophies.length, fresh: fresh.length } };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/**
 * Moves the cutover of the athletics season (#1225), confirmed in the page's window before this
 * runs. The database refuses a player and writes the admin log line.
 */
export async function setCutoverAction(month: number, day: number): Promise<CutoverState> {
  const { client } = await adminOnly();
  try {
    await setSeasonCutover({ seasons: createSupabaseSeasonRepository(client) }).execute({
      month,
      day,
    });
    revalidatePath("/", "layout");
    return { saved: { month, day } };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}
