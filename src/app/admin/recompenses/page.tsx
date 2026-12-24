import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { getPodiumFlags } from "@/application/ranking-exclusions";
import { createSupabaseRankingExclusionRepository } from "@/infra";

import { currentSeason } from "../../competition";
import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";

const text = messages.adminTrophies;

const LINES = [
  { key: "trophies", href: "/admin/trophees" },
  { key: "badges", href: "/admin/badges" },
  { key: "witness", href: "/admin/temoin-or" },
] as const;

/**
 * The « Récompenses » tab of « Règles du jeu » (#2308): one line per page, no second row of tabs;
 * the line of the trophies tells the podiums to check (#1316).
 */
export default async function AdminRewardsPage() {
  const { client } = await adminOnly();
  let toCheck = 0;
  try {
    const flags = await getPodiumFlags({
      exclusions: createSupabaseRankingExclusionRepository(client),
    }).execute({ season: await currentSeason() });
    toCheck = flags.length;
  } catch (error) {
    // The count is a hint: the page of the trophies shows the error itself.
    if (!(error instanceof UseCaseError)) throw error;
  }
  return (
    <AdminShell title={messages.adminCompetitions.section.trophies} section="trophies">
      <section aria-labelledby="rewards-title" className="flex flex-col gap-2">
        <h2 id="rewards-title" className="text-sm font-boldr text-muted-foreground">
          {text.hubTitle}
        </h2>
        <ul className="flex flex-col gap-2">
          {LINES.map(({ key, href }) => (
            <li key={key}>
              <Link
                href={href}
                className="flex min-h-11 flex-col rounded-card border border-border bg-card p-3"
              >
                <span className="font-semibold">{text.hub[key].name}</span>
                <span className="text-sm text-muted-foreground">{text.hub[key].help}</span>
                {key === "trophies" && toCheck > 0 && (
                  <span className="text-sm font-semibold text-accent-text">
                    {text.toCheck(toCheck)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
