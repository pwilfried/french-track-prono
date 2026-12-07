import { redirect } from "next/navigation";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminSignedIn, BACK_OFFICE_HOME, secondFactorAccess } from "../guard";
import { SecondFactorForm } from "./second-factor-form";

/**
 * The second factor of the back-office (#1296): an admin without an authenticator app sets one
 * up here (QR code, then its first code); an admin with one types its code. `?frais=1`: a
 * sensitive action asks for a new code even in `aal2`.
 */
export default async function SecondFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ frais?: string }>;
}) {
  const { client } = await adminSignedIn();
  const fresh = (await searchParams).frais === "1";
  const access = await secondFactorAccess(client, fresh);
  if (access === "open") redirect(BACK_OFFICE_HOME);
  return (
    <AdminShell title={messages.adminSecondFactor.title}>
      <SecondFactorForm mode={access} fresh={fresh} home={BACK_OFFICE_HOME} />
    </AdminShell>
  );
}
