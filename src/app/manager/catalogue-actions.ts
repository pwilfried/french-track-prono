"use server";

import { UseCaseError } from "@/application/errors";
import { getMyManagerBids } from "@/application/manager-bids";
import { browseManagerCatalogue } from "@/application/manager-catalogue";
import { parseCatalogueParams } from "@/domain/manager-catalogue";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";
import { createSupabaseManagerBids, createSupabaseManagerCatalogue } from "@/infra";

import { formText } from "../form-data";
import { getSessionClient } from "../session";
import { managerPorts } from "./data";

/**
 * How many athletes the catalogue would list under the filters picked in the « Filtres » sheet
 * (#2067), so « Voir les N athlètes » is right before the page reloads. `null` when it cannot say.
 */
export async function countCatalogueAction(data: FormData): Promise<number | null> {
  const leagueId = formText(data, "league");
  await managerPorts(`/manager/${leagueId}/catalogue`);
  const params = parseCatalogueParams({
    sexe: formText(data, "sexe"),
    famille: formText(data, "famille"),
    epreuve: formText(data, "epreuve"),
    libres: formText(data, "libres"),
    participation: formText(data, "participation"),
    tri: formText(data, "tri"),
    budget: formText(data, "budget"),
    encheres: formText(data, "encheres"),
  });
  const client = await getSessionClient();
  const catalogue = createSupabaseManagerCatalogue(client);
  try {
    const mine = await getMyManagerBids({
      bids: createSupabaseManagerBids(client),
      catalogue,
    }).execute({ leagueId });
    const view = await browseManagerCatalogue({ catalogue }).execute({
      leagueId,
      query: formText(data, "q").slice(0, SEARCH_MAX_LENGTH),
      filter: {
        sex: params.sex,
        family: params.family,
        discipline: params.discipline,
        availableOnly: params.availableOnly,
        participation: params.participation,
        maxPrice: params.inBudget ? mine.available : null,
        onlyIds: params.myBids ? new Set(mine.bids.map((b) => b.athleteId)) : null,
      },
      sort: params.sort,
      page: 1,
    });
    return view.total;
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}
