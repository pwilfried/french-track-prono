import { UseCaseError } from "@/application/errors";
import { ErrorNotice } from "@/components/error-notice";
import { seasonName } from "@/domain/season";
import { createSupabaseRewardsAdminReader, createSupabaseTrophyRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { WitnessPickForm } from "./witness-pick-form";

const text = messages.adminTrophies;

/**
 * The reference account of the Témoin d'or, chosen among the team only (#1315), and the account
 * waiting for the next season.
 */
export default async function AdminWitnessPage() {
  const { client } = await adminOnly();
  const back = { href: "/admin/recompenses", label: text.backToRewards };
  const rewards = createSupabaseRewardsAdminReader(client);
  let data: {
    pseudo: string | null;
    candidates: { id: string; pseudo: string }[];
    pending: { pseudo: string; fromSeason: number } | null;
  } | null;
  try {
    const [pseudo, candidates, pending] = await Promise.all([
      createSupabaseTrophyRepository(client).witness(),
      rewards.witnessCandidates(),
      rewards.witnessPending(),
    ]);
    data = { pseudo, candidates, pending };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    data = null;
  }
  if (!data) {
    return (
      <AdminShell title={text.witnessPageTitle} section="trophies" back={back}>
        <ErrorNotice retryHref="/admin/temoin-or" message={messages.errors.TROPHIES_UNAVAILABLE} />
      </AdminShell>
    );
  }
  const { pseudo, candidates, pending } = data;
  const current = candidates.find((c) => c.pseudo === pseudo) ?? null;
  return (
    <AdminShell title={text.witnessPageTitle} section="trophies" back={back}>
      <p className="text-sm text-muted-foreground">{text.witnessHelp}</p>
      <p className="text-sm font-semibold">
        {pseudo ? text.witnessCurrent(pseudo) : text.witnessNone}
      </p>
      {pending && (
        <p className="text-sm font-semibold">
          {text.witnessWaiting(pending.pseudo, seasonName(pending.fromSeason))}
        </p>
      )}
      <WitnessPickForm candidates={candidates} currentId={current?.id ?? null} />
    </AdminShell>
  );
}
