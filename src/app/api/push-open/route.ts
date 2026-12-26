import { recordPushOpen } from "@/application/admin-push";
import { createPublicSupabaseClient, createSupabasePushOpenRepository } from "@/infra";

/**
 * A device reports that it opened a notification (#2106), with the single-use token received with
 * it as the body. Called by the service worker without the session cookie; always the same empty
 * answer, so that nothing tells whether the token was valid. The rate limit is in the database
 * (`record_push_open`), where it also covers a direct call.
 */
export async function POST(request: Request) {
  try {
    const opens = createSupabasePushOpenRepository(createPublicSupabaseClient());
    await recordPushOpen({ opens }).execute(await request.text());
  } catch {
    // Silent: the count is a bonus.
  }
  return new Response(null, { status: 204 });
}
