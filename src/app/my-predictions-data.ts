import { cache } from "react";

import { getMyToDoScope, type MyFinal } from "@/application/my-predictions";
import { closingWithinADay } from "@/domain/my-evening";
import { createSupabaseMyPredictionsReader } from "@/infra";

import { readOr } from "./read-or";
import { getSessionClient } from "./session";

/** The reader of « Mes pronos » (#1347), on the player's session. */
export async function myPredictionsReader() {
  return createSupabaseMyPredictionsReader(await getSessionClient());
}

/**
 * The finals the signed-in player still has to predict (« À faire »), read once per request: the
 * rail counts them, « Mes pronos » lists them. Null when they cannot be read.
 */
export const loadMyScope = cache(async (userId: string) =>
  readOr(
    "my predictions to do",
    getMyToDoScope({ reader: await myPredictionsReader() }).execute({ userId }),
    null,
  ),
);

/** The same finals, without the league context. */
export const loadMyToDo = async (userId: string) => (await loadMyScope(userId))?.finals ?? null;

/** The red dot of the rail (#1445): the finals to do that lock within 24 hours; null if unknown. */
export const railDot = (toDo: MyFinal[] | null, now: Date = new Date()) =>
  toDo ? closingWithinADay(toDo, now) : null;
