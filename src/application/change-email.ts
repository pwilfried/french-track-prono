import { validateCode, validateEmail } from "@/domain/auth";

import { UseCaseError } from "./errors";

/**
 * Port: changing the signed-in player's sign-in address (#341). A code goes to the current
 * address and another to the new one (#1278): the new address replaces the old one only once
 * both are typed, and the old one is then warned. Real adapter = Supabase Auth, fake = in memory.
 */
export interface EmailChangeService {
  request(newEmail: string): Promise<"sent" | "taken">;
  /**
   * `sentTo` is the address the code went to. "waiting" while the other code is still due,
   * "invalid" when the code is wrong, expired or already used.
   */
  confirm(sentTo: string, code: string): Promise<"changed" | "waiting" | "invalid">;
}

export function requestEmailChange(ports: { emails: EmailChangeService }) {
  return {
    async execute(input: { newEmail: string; currentEmail: string }): Promise<string> {
      const email = validateEmail(input.newEmail);
      if (!email.ok) throw new UseCaseError(email.code);
      if (email.email === input.currentEmail.toLowerCase())
        throw new UseCaseError("EMAIL_UNCHANGED");
      if ((await ports.emails.request(email.email)) === "taken")
        throw new UseCaseError("EMAIL_TAKEN");
      return email.email;
    },
  };
}

export function confirmEmailChange(ports: { emails: EmailChangeService }) {
  return {
    /** `sentTo`: the address the code was sent to, the current one or the new one. */
    async execute(input: { sentTo: string; code: string }): Promise<"changed" | "waiting"> {
      const email = validateEmail(input.sentTo);
      if (!email.ok) throw new UseCaseError(email.code);
      const code = validateCode(input.code);
      if (!code.ok) throw new UseCaseError(code.code);
      const outcome = await ports.emails.confirm(email.email, code.code);
      if (outcome === "invalid") throw new UseCaseError("CODE_INVALID");
      return outcome;
    },
  };
}
