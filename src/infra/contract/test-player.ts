import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Outfit } from "@/domain/outfit";

import { sql } from "./database";
import { latestCodeFromMailbox } from "./mailbox";
import { totpCode } from "./totp";

/**
 * What every test player wears (#2583), in the fakes too: not the default outfit, so that a read that
 * loses the outfit is seen. Nothing in it has to be won.
 */
export const TEST_OUTFIT: Outfit = {
  animal: "lievre",
  pattern: "band",
  color: "red",
  patternColor: "gold",
  number: 77,
  accessory: "none",
};

/**
 * A real player of the local Supabase: signs in with the e-mail code and gets a profile,
 * dressed in TEST_OUTFIT.
 * Returns the client that carries their session.
 */
export async function signedInPlayer(
  url: string,
  key: string,
): Promise<{ userId: string; client: SupabaseClient }> {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = `player-${crypto.randomUUID()}@example.test`;
  await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  const token = await latestCodeFromMailbox(email);
  const { data, error } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data.user) throw new Error(`could not sign the test player in: ${error?.message}`);
  const profile = await client.from("profiles").insert({
    id: data.user.id,
    pseudo: `Joueur ${crypto.randomUUID().slice(0, 8)}`,
    age_confirmed_at: new Date().toISOString(),
    animal: TEST_OUTFIT.animal,
    singlet_pattern: TEST_OUTFIT.pattern,
    bib_color: TEST_OUTFIT.color,
    pattern_color: TEST_OUTFIT.patternColor,
    bib_number: TEST_OUTFIT.number,
    accessory: TEST_OUTFIT.accessory,
  });
  if (profile.error) throw new Error(`could not create the test profile: ${profile.error.message}`);
  return { userId: data.user.id, client };
}

/**
 * Makes a test player an admin who passed the second factor (#1296): the admin flag in SQL, then
 * an authenticator app set up and its first code typed, so their client is in `aal2`.
 */
export async function promoteToAdmin(player: { userId: string; client: SupabaseClient }) {
  sql(`update profiles set is_admin = true where id = '${player.userId}'`);
  const { data, error } = await player.client.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `test ${crypto.randomUUID().slice(0, 8)}`,
  });
  if (error || !data) throw new Error(`could not set up the test admin's app: ${error?.message}`);
  // The local auth server sometimes answers a transient 500 under load: retry with a fresh code.
  let lastError = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    const verified = await player.client.auth.mfa.challengeAndVerify({
      factorId: data.id,
      code: totpCode(data.totp.secret),
    });
    if (!verified.error) return;
    lastError = verified.error.message;
    await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
  }
  throw new Error(`second factor refused: ${lastError}`);
}
