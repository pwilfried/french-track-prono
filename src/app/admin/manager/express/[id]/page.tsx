import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getExpressEvening } from "@/application/manager-express-admin";
import { ErrorNotice } from "@/components/error-notice";
import { createSupabaseExpressEveningRepository } from "@/infra";

import { messages } from "../../../../messages.fr";
import { AdminShell } from "../../../competitions/admin-shell";
import { adminOnly } from "../../../guard";
import { EveningForm } from "./evening-form";

const t = messages.managerExpress;

/**
 * Manager › Express › an evening (#2039, boards/2039 view 8): its settings, its events with the
 * athletes kept and their prices, the check of the teams, then the publication.
 */
export default async function ExpressEveningPage({ params }: { params: Promise<{ id: string }> }) {
  const { client } = await adminOnly();
  const { id } = await params;
  let evening;
  try {
    evening = await getExpressEvening({
      evenings: createSupabaseExpressEveningRepository(client),
    }).execute(id);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "EXPRESS_NOT_FOUND") notFound();
    evening = null;
  }
  return (
    <AdminShell
      title={t.prepare}
      section="manager"
      back={{ href: "/admin/manager/express", label: t.back }}
    >
      {evening ? (
        <>
          <p className="text-muted-foreground">{t.of(evening.competitionName)}</p>
          <EveningForm evening={evening} />
        </>
      ) : (
        <ErrorNotice
          retryHref={`/admin/manager/express/${id}`}
          message={messages.errors.EXPRESS_UNAVAILABLE}
        />
      )}
    </AdminShell>
  );
}
