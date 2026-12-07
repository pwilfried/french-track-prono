import { redirect } from "next/navigation";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminSignedIn, backOfficeReturn, secondFactorAccess } from "../guard";
import { SecondFactorForm } from "./second-factor-form";

/**
 * The second factor of the back-office (#1296): an admin without an authenticator app sets one
 * up here (QR code, then its first code); an admin with one types its code. `?frais=1`: a
 * sensitive action asks for a new code even in `aal2`; `?retour=…` (a known page only) brings the
 * admin back to the page that asked for it.
 */
export default async function SecondFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ frais?: string; retour?: string }>;
}) {
  const { client } = await adminSignedIn();
  const params = await searchParams;
  const fresh = params.frais === "1";
  const home = backOfficeReturn(params.retour);
  const access = await secondFactorAccess(client, fresh);
  if (access === "open") redirect(home);
  return (
    <AdminShell title={messages.adminSecondFactor.title}>
      <SecondFactorForm mode={access} fresh={fresh} home={home} />
    </AdminShell>
  );
}
