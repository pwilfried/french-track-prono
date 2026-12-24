import { BADGE_LEVELS } from "@/domain/badges";
import { createSupabaseRewardsAdminReader } from "@/infra";
import { ErrorNotice } from "@/components/error-notice";
import { UseCaseError } from "@/application/errors";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";

const text = messages.adminTrophies;

const percent = (n: number, of: number) => (of === 0 ? 0 : Math.round((n / of) * 100));

/** The share of the active players at each level of each badge (#1315), with the levels too hard. */
export default async function AdminBadgesPage() {
  const { client } = await adminOnly();
  let rows: Awaited<ReturnType<ReturnType<typeof createSupabaseRewardsAdminReader>["badgeLevels"]>>;
  try {
    rows = await createSupabaseRewardsAdminReader(client).badgeLevels();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return (
      <AdminShell
        title={text.badgesTitle}
        section="trophies"
        back={{ href: "/admin/recompenses", label: text.backToRewards }}
      >
        <ErrorNotice retryHref="/admin/badges" message={messages.errors.TROPHIES_UNAVAILABLE} />
      </AdminShell>
    );
  }
  return (
    <AdminShell
      title={text.badgesTitle}
      section="trophies"
      back={{ href: "/admin/recompenses", label: text.backToRewards }}
    >
      <p className="text-sm text-muted-foreground">{text.badgesHelp}</p>
      {rows.length === 0 || rows[0].active === 0 ? (
        <p className="text-sm">{text.badgesEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => {
            const goldShare = percent(row.gold, row.active);
            return (
              <li
                key={row.code}
                className="flex flex-col gap-1 rounded-card border border-border bg-card p-3"
              >
                <span className="font-semibold">{row.label}</span>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  {BADGE_LEVELS.map((level) => (
                    <div key={level}>
                      <dt className="text-muted-foreground">{text.levels[level]}</dt>
                      <dd className="font-semibold tabular-nums">
                        {percent(row[level], row.active)} %
                      </dd>
                    </div>
                  ))}
                </dl>
                {row.gold === 0 ? (
                  <p className="text-sm font-semibold text-accent-text">{text.badgeNobodyGold}</p>
                ) : (
                  goldShare < 1 && (
                    <p className="text-sm font-semibold text-accent-text">{text.badgeFewGold}</p>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </AdminShell>
  );
}
