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
import {
  placeManagerDraft,
  validateManagerDraft,
  withdrawManagerDraft,
} from "@/application/manager-drafts";
import { createSupabaseManagerBids, createSupabaseManagerDrafts } from "@/infra";

import { formText } from "../form-data";
import { getSessionClient } from "../session";
import { managerPorts } from "./data";

export type BidFormState = { error?: ErrorCode };

/**
 * Places, changes (intent "bid") or withdraws (intent "withdraw") a secret bid (#422), or, with
 * « draft », a line of the draft of bids (#1167).
 */
export async function managerBidAction(_: BidFormState, data: FormData): Promise<BidFormState> {
  const leagueId = formText(data, "league");
  const athleteId = formText(data, "athlete");
  await managerPorts(`/manager/${leagueId}/catalogue`);
  const client = await getSessionClient();
  const ports = {
    bids: createSupabaseManagerBids(client),
    drafts: createSupabaseManagerDrafts(client),
  };
  const draft = formText(data, "draft") === "1";
  try {
    if (draft && formText(data, "intent") === "withdraw") {
      await withdrawManagerDraft(ports).execute({ leagueId, athleteId });
    } else if (draft) {
      await placeManagerDraft(ports).execute({
        leagueId,
        athleteId,
        amount: formText(data, "amount"),
      });
    } else if (formText(data, "intent") === "withdraw") {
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

/**
 * « Valider mon brouillon » (#1167): the draft becomes the bids of round 1; the catalogue then says
 * so, with the lines set aside and why (in the address, so the notice survives a reload).
 */
export async function validateDraftAction(_: BidFormState, data: FormData): Promise<BidFormState> {
  const leagueId = formText(data, "league");
  await managerPorts(`/manager/${leagueId}/catalogue`);
  const ports = { drafts: createSupabaseManagerDrafts(await getSessionClient()) };
  let setAside;
  try {
    ({ setAside } = await validateManagerDraft(ports).execute({ leagueId }));
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath(`/manager/${leagueId}`);
  revalidatePath(`/manager/${leagueId}/catalogue`);
  const params = new URLSearchParams({ brouillon: "valide" });
  if (setAside.length > 0) {
    params.set("ecartes", setAside.map((l) => `${l.athleteId}:${l.code}`).join(","));
  }
  redirect(`/manager/${leagueId}/catalogue?${params.toString()}`);
}
