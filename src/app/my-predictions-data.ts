import { cache } from "react";

import { getMyPredictionsToDo } from "@/application/my-predictions";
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
export const loadMyToDo = cache(async (userId: string) =>
  readOr(
    "my predictions to do",
    getMyPredictionsToDo({ reader: await myPredictionsReader() }).execute({ userId }),
    null,
  ),
);
