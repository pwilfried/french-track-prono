"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  answerReplacement,
  cancelReplacement,
  inviteReplacement,
} from "@/application/manager-replacement";

import { formText } from "../form-data";
import { managerPorts, replacementPorts } from "./data";

export type ReplacementFormState = { error?: ErrorCode; kept?: boolean };

/** The page of the place: the pending invitation shows there, with « Annuler ». */
const placePath = (league: string, leaving: string) =>
  `/manager/${encodeURIComponent(league)}/remplacer?joueur=${encodeURIComponent(leaving)}`;

/** Sends the invitation (#1984); nothing changes until the invitee accepts. */
export async function inviteReplacementAction(
  _: ReplacementFormState,
  data: FormData,
): Promise<ReplacementFormState> {
  const leagueId = formText(data, "league");
  const leavingId = formText(data, "leaving");
  await managerPorts(placePath(leagueId, leavingId));
  try {
    await inviteReplacement(await replacementPorts()).execute({
      leagueId,
      leavingId,
      pseudo: formText(data, "pseudo"),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect(`${placePath(leagueId, leavingId)}&envoyee=1`);
}

/** Withdraws the pending invitation, then back to the page it was withdrawn from. */
export async function cancelReplacementAction(
  _: ReplacementFormState,
  data: FormData,
): Promise<ReplacementFormState> {
  const leagueId = formText(data, "league");
  const leavingId = formText(data, "leaving");
  await managerPorts(placePath(leagueId, leavingId));
  try {
    await cancelReplacement(await replacementPorts()).execute({
      invitationId: formText(data, "invitation"),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect(`${placePath(leagueId, leavingId)}&annulee=1`);
}

/**
 * « Garder mon équipe », from the home page (#2263): the player the creator wants replaced refuses.
 * The confirmation shows in place of the button.
 */
export async function keepTeamAction(
  _: ReplacementFormState,
  data: FormData,
): Promise<ReplacementFormState> {
  await managerPorts("/");
  try {
    await cancelReplacement(await replacementPorts()).execute({
      invitationId: formText(data, "invitation"),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  return { kept: true };
}

/** The invitee takes the team (then lands in the league) or declines (back to Manager). */
export async function answerReplacementAction(
  _: ReplacementFormState,
  data: FormData,
): Promise<ReplacementFormState> {
  const invitationId = formText(data, "invitation");
  const accept = formText(data, "intent") === "accept";
  await managerPorts(`/manager/invitations/${encodeURIComponent(invitationId)}`);
  let leagueId: string;
  try {
    leagueId = await answerReplacement(await replacementPorts()).execute({ invitationId, accept });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect(accept ? `/manager/${leagueId}?reprise=1` : "/manager?refusee=1");
}
