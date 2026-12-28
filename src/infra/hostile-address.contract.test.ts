import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { clearMailbox, latestCodeFromMailbox, latestMessageHtml } from "./contract/mailbox";

// An address is the only thing a player writes in the e-mails of Supabase (#2599): real templates,
// real mailbox. Runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const newClient = () =>
  createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });

describe.skipIf(!url || !key)("a hostile e-mail address", () => {
  it.each(["<b>x</b>@example.test", '"<a href=https://evil.test>x</a>"@example.test'])(
    "gets no e-mail when it carries HTML: %s",
    async (email) => {
      const { error } = await newClient().auth.signInWithOtp({ email });

      expect(error?.status).toBe(400);
    },
  );

  it("does not choose the site of the button, nor add text to the e-mail", async () => {
    const email = `redirect-${crypto.randomUUID()}@example.test`;
    await newClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: "https://evil.test", data: { pseudo: "Evil <b>text</b>" } },
    });
    await latestCodeFromMailbox(email);

    expect(await latestMessageHtml(email)).not.toMatch(/evil/i);
  });

  it("is escaped in the e-mail of an address change", async () => {
    const before = `escape-${crypto.randomUUID()}@example.test`;
    const client = newClient();
    await client.auth.signInWithOtp({ email: before });
    const { error } = await client.auth.verifyOtp({
      email: before,
      token: await latestCodeFromMailbox(before),
      type: "email",
    });
    expect(error).toBeNull();
    await clearMailbox(before);

    // The HTML characters an address may hold; the current address reads the new one.
    const id = crypto.randomUUID();
    await client.auth.updateUser({ email: `a'b&lt-${id}@example.test` });
    await latestCodeFromMailbox(before);

    expect(await latestMessageHtml(before)).toContain(`a&#39;b&amp;lt-${id}@example.test`);
  });
});
