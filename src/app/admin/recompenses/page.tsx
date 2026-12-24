import Link from "next/link";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";

const text = messages.adminTrophies;

const LINES = [
  { key: "trophies", href: "/admin/trophees" },
  { key: "badges", href: "/admin/badges" },
  { key: "witness", href: "/admin/temoin-or" },
] as const;

/** The « Récompenses » tab of « Règles du jeu » (#2308): one line per page, no second row of tabs. */
export default async function AdminRewardsPage() {
  await adminOnly();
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
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
