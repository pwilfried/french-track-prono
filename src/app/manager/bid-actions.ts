"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  closeMyManagerMercato,
  finishManagerRound,
  placeManagerBid,
  withdrawManagerBid,
} from "@/application/manager-bids";
import { createSupabaseManagerBids } from "@/infra";

import { formText } from "../form-data";
import { getSessionClient } from "../session";
import { managerPorts } from "./data";

export type BidFormState = { error?: ErrorCode };

/** Places, changes (intent "bid") or withdraws (intent "withdraw") a secret bid (#422). */
export async function managerBidAction(_: BidFormState, data: FormData): Promise<BidFormState> {
  const leagueId = formText(data, "league");
  const athleteId = formText(data, "athlete");
  await managerPorts(`/manager/${leagueId}/catalogue`);
  const ports = { bids: createSupabaseManagerBids(await getSessionClient()) };
  try {
    if (formText(data, "intent") === "withdraw") {
      await withdrawManagerBid(ports).execute({ leagueId, athleteId });
    } else {
      await placeManagerBid(ports).execute({
        leagueId,
        athleteId,
        amount: formText(data, "amount"),
      });
    }
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath(`/manager/${leagueId}/catalogue`);
  return {};
}

/** « J'ai fini mon mercato » (#1166): the player closes their own mercato. */
export async function closeMyMercatoAction(_: BidFormState, data: FormData): Promise<BidFormState> {
  const leagueId = formText(data, "league");
  await managerPorts(`/manager/${leagueId}/catalogue`);
  const ports = { bids: createSupabaseManagerBids(await getSessionClient()) };
  try {
    await closeMyManagerMercato(ports).execute({ leagueId });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath(`/manager/${leagueId}`);
  revalidatePath(`/manager/${leagueId}/catalogue`);
  // If they were the last one, the mercato ended: the catalogue opens the reveal (#604).
  redirect(`/manager/${leagueId}/catalogue`);
}

/** The player finished the open round (#1084); the last one to finish closes it. */
export async function finishRoundAction(_: BidFormState, data: FormData): Promise<BidFormState> {
  const leagueId = formText(data, "league");
  await managerPorts(`/manager/${leagueId}/catalogue`);
  const ports = { bids: createSupabaseManagerBids(await getSessionClient()) };
  try {
    await finishManagerRound(ports).execute({ leagueId });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath(`/manager/${leagueId}`);
  revalidatePath(`/manager/${leagueId}/catalogue`);
  // If the round closed, the catalogue opens its reveal (#604).
  redirect(`/manager/${leagueId}/catalogue`);
}
