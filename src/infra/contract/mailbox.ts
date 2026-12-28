import { createClient } from "@supabase/supabase-js";

import { onPreprod } from "./database";

// Reads sign-in codes from the local test mailbox (Mailpit), for tests against local Supabase.
// Against pre-production (#695) there is no mailbox: the code comes from the Auth admin API.
const mailbox = process.env.SUPABASE_MAILBOX_URL ?? "http://127.0.0.1:54324";

type Summary = { ID: string; Subject?: string; To?: { Address?: string }[] };

/**
 * Messages sent to exactly this address, latest first. Mailpit's `to:` search matches a part of
 * the address: `moved-a@example.test` would also answer for `a@example.test` (#1278).
 */
async function messagesTo(email: string): Promise<Summary[]> {
  const search = await fetch(`${mailbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
  const { messages } = (await search.json()) as { messages?: Summary[] };
  const wanted = email.toLowerCase();
  return (messages ?? []).filter((message) =>
    message.To?.some((to) => to.Address?.toLowerCase() === wanted),
  );
}

async function readMessage(id: string) {
  const response = await fetch(`${mailbox}/api/v1/message/${id}`);
  return (await response.json()) as { Text?: string; HTML?: string; Subject?: string };
}

/** The HTML of the latest message sent to an address; read its code first, to wait for it. */
export async function latestMessageHtml(email: string): Promise<string> {
  const [latest] = await messagesTo(email);
  if (!latest) throw new Error(`no message for ${email}`);
  return (await readMessage(latest.ID)).HTML ?? "";
}

/** The text of a message without its tags, on one line. */
function readableText(message: string): string {
  return message.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

/** The 6-digit code under its label, in any of the e-mails (scripts/email-templates.mjs). */
export function codeInMessage(message: string): string | undefined {
  // Mailpit may render the code with markers around it: allow a few non-digits before it.
  return /code (?:de connexion|pour entrer|de cette adresse)\D{0,20}(\d{6})/i.exec(
    readableText(message),
  )?.[1];
}

/** Reads the 6-digit code of the latest message sent to an address in the local test mailbox. */
export async function latestCodeFromMailbox(email: string): Promise<string> {
  if (onPreprod()) return codeFromAdminApi(email);
  let seen = "no message";
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const id = (await messagesTo(email))[0]?.ID;
    if (id) {
      const message = await readMessage(id);
      // The template is HTML: read the text part when there is one, else the HTML.
      const body = readableText(message.Text || (message.HTML ?? ""));
      const code = codeInMessage(body);
      if (code) return code;
      seen = `message "${message.Subject}" without the code, start of body: ${body.slice(0, 600)}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no sign-in code found for ${email} in ${mailbox} (${seen})`);
}

/** True once a message with this subject reaches the address in the local test mailbox. */
export async function hasMessageFromMailbox(email: string, subject: string): Promise<boolean> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const messages = await messagesTo(email);
    if (messages.some((message) => message.Subject === subject)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

/** Deletes the messages sent to an address, so the next code read is the one asked for next. */
export async function clearMailbox(email: string): Promise<void> {
  if (onPreprod()) return;
  await fetch(`${mailbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`, {
    method: "DELETE",
  });
}

/**
 * Pre-production only (service role key of the pre-production project): a fresh sign-in code for
 * an existing account. It replaces the one sent by e-mail, so it is asked once the app has sent
 * that one (the code field is shown).
 */
async function codeFromAdminApi(email: string): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY needed");
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.email_otp) {
    throw new Error(`no sign-in code for ${email} from the admin API: ${error?.message}`);
  }
  return data.properties.email_otp;
}
