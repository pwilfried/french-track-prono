import type { SupabaseClient } from "@supabase/supabase-js";

import type { EmailChangeService } from "@/application/change-email";
import { UseCaseError } from "@/application/errors";

/**
 * The client must carry the player's session. With « Secure email change » on (#1278), Supabase
 * sends a code to the current address and another to the new one; the address changes, and the
 * old one is warned, once both are typed.
 */
export function createSupabaseEmailChangeService(client: SupabaseClient): EmailChangeService {
  return {
    async request(newEmail) {
      const { error } = await client.auth.updateUser({ email: newEmail });
      if (!error) return "sent";
      if (error.code === "email_exists" || error.status === 422) return "taken";
      throw new UseCaseError("AUTH_UNAVAILABLE");
    },

    async confirm(sentTo, code) {
      const { data, error } = await client.auth.verifyOtp({
        email: sentTo,
        token: code,
        type: "email_change",
      });
      // The first of the two codes is accepted without a session: the other one is still due.
      if (!error) return data.session ? "changed" : "waiting";
      // A refused code answers with a 4xx status; no status or a 5xx means the service failed.
      if (error.status !== undefined && error.status >= 400 && error.status < 500)
        return "invalid";
      throw new UseCaseError("AUTH_UNAVAILABLE");
    },
  };
}
