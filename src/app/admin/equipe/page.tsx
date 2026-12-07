import { listAdminTeam, type TeamMember } from "@/application/admin-team";
import { UseCaseError } from "@/application/errors";
import { ErrorNotice } from "@/components/error-notice";
import { TIME_ZONE } from "@/domain/competition";
import { createSupabaseAdminTeamRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly, freshCodePage, secondFactorAccess } from "../guard";
import { TeamAdmin, type TeamRow } from "./team-admin";

const text = messages.adminTeam;
const day = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/**
 * Back-office › Équipe admin (#1297): who can open the back-office, their last sign-in and second
 * factor. The owner adds or removes an admin, after a fresh code of their app (`?ajout=1`: back
 * from that code, the add sheet opens again).
 */
export default async function AdminTeamPage({
  searchParams,
}: {
  searchParams: Promise<{ ajout?: string }>;
}) {
  const { userId, client } = await adminOnly();
  let team: TeamMember[] | "error";
  try {
    team = await listAdminTeam({ team: createSupabaseAdminTeamRepository(client) }).execute();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    team = "error";
  }
  const isOwner = team !== "error" && team.some((m) => m.id === userId && m.role === "owner");
  const fresh = isOwner && (await secondFactorAccess(client, true)) === "open";
  const rows: TeamRow[] =
    team === "error"
      ? []
      : team.map((member) => ({
          ...member,
          lastSignInLabel: member.lastSignInAt
            ? text.lastSignIn(day.format(new Date(member.lastSignInAt)))
            : text.neverSignedIn,
        }));

  return (
    <AdminShell title={`🔐 ${text.title}`} section="team">
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      {team === "error" ? (
        <ErrorNotice retryHref="/admin/equipe" message={messages.errors.ADMIN_TEAM_UNAVAILABLE} />
      ) : (
        <TeamAdmin
          members={rows}
          owner={isOwner}
          fresh={fresh}
          freshHrefs={{ add: freshCodePage("equipe-ajout"), remove: freshCodePage("equipe") }}
          openAdd={fresh && (await searchParams).ajout === "1"}
        />
      )}
      <section
        aria-labelledby="security-rules"
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-4"
      >
        <h2 id="security-rules" className="font-extrabold">
          {text.rulesTitle}
        </h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          {text.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
