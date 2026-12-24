import { messages } from "../../../../messages.fr";
import { adminOnly } from "../../../guard";
import { AdminShell } from "../../admin-shell";
import { EveningForm } from "./evening-form";

/** « Saisir toute la soirée » (#2300): one document, every final of the competition. */
export default async function EveningResultsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await adminOnly();
  const { slug } = await params;
  const t = messages.eveningResults;
  return (
    <AdminShell title={t.title} back={{ href: "/admin", label: t.back }} section="results">
      <p className="text-sm text-muted-foreground">{t.intro}</p>
      <EveningForm competition={slug} />
    </AdminShell>
  );
}
