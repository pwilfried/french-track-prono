"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isListRefusal, type ErrorCode } from "@/application/errors";
import { playLeagueJoker } from "@/application/league-jokers";
import { savePredictionLeagues } from "@/application/prediction-leagues";
import { savePrediction } from "@/application/save-prediction";
import { isPredictionJoker, type PredictionJoker } from "@/domain/league-jokers";
import type { PodiumDraft } from "@/domain/podium-draft";
import {
  createSupabaseLeagueJokerRepository,
  createSupabasePredictionLeagueRepository,
  createSupabasePredictionRepository,
} from "@/infra";

import { formText } from "../../form-data";
import { publicDisciplines } from "../../public-data";
import { getCurrentUser, getSessionClient } from "../../session";
import { refusalCode } from "../../suspension";

export type MarkTexts = { first: string; second: string; third: string };

export type PredictionState = {
  draft: PodiumDraft;
  /** The marks as typed, kept when the save fails. */
  marks: MarkTexts;
  saved?: boolean;
  error?: ErrorCode;
};

export async function savePredictionAction(
  _: PredictionState,
  data: FormData,
): Promise<PredictionState> {
  const slug = formText(data, "slug");
  const text = (name: string) => formText(data, name) || null;
  const state: PredictionState = {
    draft: { first: text("first"), second: text("second"), third: text("third") },
    marks: {
      first: formText(data, "m1"),
      second: formText(data, "m2"),
      third: formText(data, "m3"),
    },
  };
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(`/epreuves/${slug}`)}`);

  try {
    // Reads the marks and says clearly why one is refused; the database checks them against the
    // event anyway. The bounds are the ones of now, not of when the page was opened (#2379).
    const discipline = Object.values(state.marks).some((mark) => mark.trim() !== "")
      ? (await publicDisciplines().list()).find((d) => d.name === formText(data, "discipline"))
      : undefined;
    await savePrediction({
      predictions: createSupabasePredictionRepository(await getSessionClient()),
    }).execute({
      userId: user.userId,
      eventId: formText(data, "eventId"),
      first: formText(data, "first"),
      second: formText(data, "second"),
      third: formText(data, "third"),
      marks: state.marks,
      markUnit: discipline?.unit,
      markRange: discipline?.markRange,
    });
  } catch (error) {
    const code = refusalCode(error);
    // The list on screen is out of date: the page is read again with the refusal (#3170).
    if (isListRefusal(code)) revalidatePath(`/epreuves/${slug}`);
    return { ...state, error: code };
  }
  revalidatePath("/competitions");
  return { ...state, saved: true };
}

/**
 * Sets the leagues the player's prediction of the event counts in (#1068), from the sheet after a
 * save or the switches of the event page. The page and the leagues are read again.
 */
export async function savePredictionLeaguesAction(
  slug: string,
  eventId: string,
  leagueIds: string[],
): Promise<{ error?: ErrorCode }> {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(`/epreuves/${slug}`)}`);
  try {
    await savePredictionLeagues({
      predictionLeagues: createSupabasePredictionLeagueRepository(await getSessionClient()),
    }).execute({ eventId, leagueIds });
  } catch (error) {
    return { error: refusalCode(error) };
  }
  revalidatePath(`/epreuves/${slug}`);
  return {};
}

/**
 * Plays a league joker on the player's prediction of the event, or takes it back (`joker` null),
 * from the hand of cards of a league in « Sors tes jokers » (#1090, #1121). `target`: the member a
 * sabotage aims at (#1247); `mark`: the winner's mark of a chrono (#1248). The page is read again.
 */
export async function playLeagueJokerAction(
  slug: string,
  eventId: string,
  leagueId: string,
  joker: PredictionJoker | null,
  target?: string | null,
  mark?: number | null,
): Promise<{ error?: ErrorCode }> {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(`/epreuves/${slug}`)}`);
  if (joker !== null && !isPredictionJoker(joker)) return { error: "JOKER_NOT_AVAILABLE" };
  if (target != null && (typeof target !== "string" || target.length > 64)) {
    return { error: "JOKER_BAD_TARGET" };
  }
  if (mark != null && (typeof mark !== "number" || !Number.isFinite(mark))) {
    return { error: "JOKER_BAD_MARK" };
  }
  try {
    await playLeagueJoker({
      jokers: createSupabaseLeagueJokerRepository(await getSessionClient()),
    }).execute({ leagueId, eventId, joker, target: target ?? null, mark: mark ?? null });
  } catch (error) {
    return { error: refusalCode(error) };
  }
  revalidatePath(`/epreuves/${slug}`);
  return {};
}
