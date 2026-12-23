import { createSupabaseMyFinalsReader } from "@/infra";

import { getSessionClient } from "../../session";

/** The signed-in player's finals, read with their session: never in the shared cache (#1828). */
export async function myFinals() {
  return createSupabaseMyFinalsReader(await getSessionClient());
}
