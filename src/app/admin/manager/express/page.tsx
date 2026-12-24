import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { listCompetitions } from "@/application/list-competitions";
import { listExpressEvenings } from "@/application/manager-express-admin";
import { ErrorNotice } from "@/components/error-notice";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabaseExpressEveningRepository,
} from "@/infra";

import { currentDay } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { NewEveningForm } from "./new-evening-form";

const t = messages.managerExpress;

/** Manager › Express (#2039): the evenings prepared, and a new one from a coming competition. */
export default async function ManagerExpressPage() {
  const { client } = await adminOnly();
  let loaded;
  try {
    const [evenings, competitions] = await Promise.all([
      listExpressEvenings({ evenings: createSupabaseExpressEveningRepository(client) }).execute(),
      listCompetitions({ competitions: createSupabaseCompetitionAdminRepository(client) }).execute({
        today: currentDay(),
      }),
    ]);
    loaded = {
      evenings,
      competitions: competitions.coming.map((c) => ({
        slug: c.slug,
        name: c.name,
        dates: messages.competition.dates(c.startsOn, c.endsOn),
      })),
    };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    loaded = null;
  }

  return (
    <AdminShell
      title={t.title}
      section="manager"
      back={{ href: "/admin/competitions", label: t.backToCompetitions }}
    >
      <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      {loaded ? (
        <>
          <NewEveningForm competitions={loaded.competitions} />
          <section aria-labelledby="express-evenings" className="flex flex-col gap-2">
            <h2 id="express-evenings" className="font-display text-xl font-bold uppercase">
              {t.list}
            </h2>
            {loaded.evenings.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.empty}</p>
            ) : (
              <ul aria-label={t.list} className="flex flex-col gap-2">
                {loaded.evenings.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/admin/manager/express/${e.id}`}
                      aria-label={t.open(e.competitionName)}
                      className="flex min-h-11 flex-col rounded-card border border-border bg-card p-3.5"
                    >
                      <span className="font-bold break-words">{e.competitionName}</span>
                      <span className="text-sm text-muted-foreground">
                        {e.lockAt ? t.publishedAt(e.lockAt) : t.draft}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <ErrorNotice
          retryHref="/admin/manager/express"
          message={messages.errors.EXPRESS_UNAVAILABLE}
        />
      )}
    </AdminShell>
  );
}
