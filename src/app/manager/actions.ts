"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  changeManagerLeagueJokers,
  createManagerLeague,
  joinManagerLeague,
  joinPublicManagerLeague,
  deleteManagerLeague,
  leaveManagerLeague,
} from "@/application/manager-leagues";

import { isManagerJoker, type ManagerJoker } from "@/domain/manager-jokers";

import { formText, formTexts } from "../form-data";
import { managerPorts } from "./data";

// After a change, `refresh()` drops the pages the browser keeps (#824): the Manager home lists the
// new league at once.

export type ManagerLeagueFormState = {
  value: string;
  isPublic: boolean;
  players: number;
  competitionIds: string[];
  /** The jokers chosen, given back with an error (#2212). */
  jokers?: ManagerJoker[];
  error?: ErrorCode;
};

export async function createManagerLeagueAction(
  _: ManagerLeagueFormState,
  data: FormData,
): Promise<ManagerLeagueFormState> {
  const value = formText(data, "name");
  const isPublic = formText(data, "public") === "1";
  const players = Number(formText(data, "players"));
  const competitionIds = formTexts(data, "competitions");
  // A public league sends no card: it gets its fixed set (#2212).
  const sent = formTexts(data, "joker");
  const jokers = sent.length > 0 ? sent : undefined;
  const ports = await managerPorts("/manager/creer");
  let id: string;
  try {
    id = (
      await createManagerLeague(ports).execute({
        name: value,
        isPublic,
        players,
        competitionIds,
        jokers,
      })
    ).id;
  } catch (error) {
    if (error instanceof UseCaseError) {
      const kept = jokers?.filter(isManagerJoker);
      return { value, isPublic, players, competitionIds, jokers: kept, error: error.code };
    }
    throw error;
  }
  refresh();
  redirect(`/manager/${id}`);
}

export type JoinManagerLeagueState = { value: string; error?: ErrorCode };

/** Joins with a code; a player already in the league is simply taken to it. */
export async function joinManagerLeagueAction(
  _: JoinManagerLeagueState,
  data: FormData,
): Promise<JoinManagerLeagueState> {
  const value = formText(data, "code");
  const ports = await managerPorts(`/manager/rejoindre?code=${encodeURIComponent(value)}`);
  let id: string;
  try {
    id = await joinManagerLeague(ports).execute({ code: value });
  } catch (error) {
    if (error instanceof UseCaseError) return { value, error: error.code };
    throw error;
  }
  refresh();
  redirect(`/manager/${id}`);
}

/** Joins a public league in one tap, from the list. */
export async function joinPublicManagerLeagueAction(
  _: JoinManagerLeagueState,
  data: FormData,
): Promise<JoinManagerLeagueState> {
  const leagueId = formText(data, "league");
  const ports = await managerPorts("/manager");
  let id: string;
  try {
    id = await joinPublicManagerLeague(ports).execute({ id: leagueId });
  } catch (error) {
    if (error instanceof UseCaseError) return { value: leagueId, error: error.code };
    throw error;
  }
  refresh();
  redirect(`/manager/${id}`);
}

export type LeaveManagerLeagueState = { error?: ErrorCode };

/** Leaves a league before its mercato (#1983); the Manager home then says it is done. */
export async function leaveManagerLeagueAction(
  _: LeaveManagerLeagueState,
  data: FormData,
): Promise<LeaveManagerLeagueState> {
  const leagueId = formText(data, "league");
  const ports = await managerPorts(`/manager/${leagueId}`);
  try {
    await leaveManagerLeague(ports).execute({ id: leagueId });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect("/manager?quittee=1");
}

export type DeleteManagerLeagueState = { error?: ErrorCode };

/** The creator deletes a league before its mercato (#1985); the Manager home then says it is done. */
export async function deleteManagerLeagueAction(
  _: DeleteManagerLeagueState,
  data: FormData,
): Promise<DeleteManagerLeagueState> {
  const leagueId = formText(data, "league");
  const ports = await managerPorts(`/manager/${leagueId}`);
  try {
    await deleteManagerLeague(ports).execute({ id: leagueId });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect("/manager?supprimee=1");
}

export type ManagerJokersFormState = {
  leagueId: string;
  jokers?: ManagerJoker[];
  error?: ErrorCode;
};

/** The creator changes the 5 jokers of the league, until the mercato opens (#2212). */
export async function changeManagerLeagueJokersAction(
  state: ManagerJokersFormState,
  data: FormData,
): Promise<ManagerJokersFormState> {
  const leagueId = state.leagueId;
  const sent = formTexts(data, "joker");
  const ports = await managerPorts(`/manager/${leagueId}/jokers`);
  try {
    await changeManagerLeagueJokers(ports).execute({ leagueId, jokers: sent });
  } catch (error) {
    if (error instanceof UseCaseError) {
      return { leagueId, jokers: sent.filter(isManagerJoker), error: error.code };
    }
    throw error;
  }
  refresh();
  redirect(`/manager/${leagueId}`);
}
