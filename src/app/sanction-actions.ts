"use server";

import { revalidatePath } from "next/cache";

import { closeSanctionNotice } from "@/application/sanctions";
import { createSupabaseSanctionRepository } from "@/infra";

import { getSessionClient } from "./session";

/** « J'ai compris », or « Te revoilà en piste » closed (#2387): not told again, on any device. */
export async function closeSanctionNoticeAction(id: string): Promise<void> {
  await closeSanctionNotice({
    sanctions: createSupabaseSanctionRepository(await getSessionClient()),
  }).execute({ id: String(id) });
  revalidatePath("/");
}
