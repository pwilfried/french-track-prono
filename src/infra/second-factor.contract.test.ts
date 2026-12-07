import { describe, expect, it } from "vitest";

import { totpCode } from "./contract/totp";
import { signedInPlayer } from "./contract/test-player";
import { readSecondFactor, startSecondFactorEnrolment, verifySecondFactor } from "./index";

// The real auth server only (#1296): runs when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

describe.runIf(url && key)("second factor (Supabase local)", () => {
  it("a player signed in with the e-mail code is in aal1 without an app", async () => {
    const { client } = await signedInPlayer(url!, key!);
    expect(await readSecondFactor(client)).toEqual({
      level: "aal1",
      enrolled: false,
      verifiedAt: null,
    });
  });

  it("a wrong code is refused, the code of the app moves the session to aal2", async () => {
    const { client } = await signedInPlayer(url!, key!);
    const enrolment = await startSecondFactorEnrolment(client);
    expect(enrolment?.qrCode).toMatch(/^data:image\/svg/);
    const right = totpCode(enrolment!.secret);
    const wrong = right === "000000" ? "111111" : "000000";

    expect(await verifySecondFactor(client, wrong, enrolment!.factorId)).toBe(false);
    expect(await verifySecondFactor(client, right, enrolment!.factorId)).toBe(true);

    const state = await readSecondFactor(client);
    expect(state).toMatchObject({ level: "aal2", enrolled: true });
    expect(Math.abs(state.verifiedAt! - Date.now() / 1000)).toBeLessThan(60);
  });

  it("starting again drops the app never confirmed: only the QR code on screen works", async () => {
    const { client } = await signedInPlayer(url!, key!);
    await startSecondFactorEnrolment(client);
    const second = await startSecondFactorEnrolment(client);
    const { data } = await client.auth.mfa.listFactors();
    expect(data?.all.map((factor) => factor.id)).toEqual([second!.factorId]);
  });
});
