import Link from "next/link";

import { athleteUses, previewAthleteMerge } from "@/application/athlete-cleanup";
import type { AthleteFile } from "@/application/edit-athlete";
import { UseCaseError } from "@/application/errors";
import { getAthleteFile, searchAthletesPage } from "@/application/list-athletes";
import { SubmitButton } from "@/components/account/submit-button";
import { createSupabaseAthleteAdminRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import type { adminOnly } from "../../guard";
import { deleteAthleteAction, mergeAthleteAction } from "../actions";

const text = messages.adminAthletes;
const field = "min-h-12 flex-1 rounded-xl border-2 border-border bg-background px-3 text-base";
const card = "flex flex-col gap-3 rounded-card border border-border bg-card p-3.5";
/** Other athletes offered to keep at once. */
const MERGE_CHOICES = 8;

/** The athlete to keep the admin chose, and where the merge would meet a conflict. */
async function mergeTarget(
  athletes: ReturnType<typeof createSupabaseAthleteAdminRepository>,
  file: AthleteFile,
  keepSlug: string,
) {
  try {
    const keep = await getAthleteFile({ athletes }).execute({ slug: keepSlug });
    if (keep.athleteId === file.athleteId) return null;
    const conflicts = await previewAthleteMerge({ athletes }).execute({
      fromId: file.athleteId,
      intoId: keep.athleteId,
    });
    return { keep, conflicts };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/**
 * The end of an athlete page (#1214): « Fusionner avec… » (search, then confirm or the conflicts)
 * and « Supprimer », offered only when the athlete is used nowhere (otherwise the reason).
 */
export async function AthleteCleanup({
  client,
  file,
  slug,
  query,
  keepSlug,
}: {
  client: Awaited<ReturnType<typeof adminOnly>>["client"];
  file: AthleteFile;
  slug: string;
  query: string;
  keepSlug: string;
}) {
  const athletes = createSupabaseAthleteAdminRepository(client);
  const [uses, found, target] = await Promise.all([
    athleteUses({ athletes }).execute({ athleteId: file.athleteId }),
    query ? searchAthletesPage({ athletes }).execute({ query, limit: MERGE_CHOICES + 1 }) : null,
    keepSlug ? mergeTarget(athletes, file, keepSlug) : null,
  ]);
  const choices = (found?.items ?? [])
    .filter((a) => a.athleteId !== file.athleteId)
    .slice(0, MERGE_CHOICES);
  const here = `/admin/athletes/${slug}`;

  return (
    <>
      <section id="fusion" aria-labelledby="merge-title" className={card}>
        <h2 id="merge-title" className="font-bold">
          {text.merge.title}
        </h2>
        <p className="text-sm text-muted-foreground">{text.merge.hint}</p>
        {target ? (
          <div className="flex flex-col gap-3 rounded-xl bg-muted p-3">
            {target.conflicts.length > 0 ? (
              <>
                <p role="alert" className="text-sm font-semibold text-accent-text">
                  {text.merge.conflicts}
                </p>
                <ul className="list-disc pl-5 text-sm">
                  {target.conflicts.map((c, i) => (
                    <li key={i} className="break-words">
                      {c.kind === "event"
                        ? text.merge.conflictEvent(
                            c.competition,
                            c.discipline,
                            messages.events.gender[c.gender],
                          )
                        : text.merge.conflictManager(c.league)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <form action={mergeAthleteAction} className="flex flex-col gap-2">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="athleteId" value={file.athleteId} />
                <input type="hidden" name="intoId" value={target.keep.athleteId} />
                <p className="break-words font-bold">
                  {text.merge.confirmTitle(
                    `${file.name} · ${file.countryCode} · ${messages.events.gender[file.gender]}`,
                    `${target.keep.name} · ${target.keep.countryCode} · ${messages.events.gender[target.keep.gender]}`,
                  )}
                </p>
                <p className="text-sm">{text.merge.confirmBody}</p>
                <SubmitButton pendingLabel={text.merge.merging}>{text.merge.confirm}</SubmitButton>
              </form>
            )}
            <Link
              href={`${here}#fusion`}
              className="inline-flex min-h-11 items-center self-start font-semibold text-brand underline dark:text-secondary"
            >
              {text.merge.cancel}
            </Link>
          </div>
        ) : (
          <>
            <form method="get" action={`${here}#fusion`} role="search" className="flex gap-2">
              <label htmlFor="merge-q" className="sr-only">
                {text.merge.search}
              </label>
              <input
                id="merge-q"
                type="search"
                name="fusion"
                defaultValue={query}
                maxLength={60}
                placeholder={text.merge.search}
                className={field}
              />
              <SubmitButton
                navigates
                variant="outline"
                pendingLabel={text.merge.searchSubmit}
                className="min-h-12 rounded-full px-4"
              >
                {text.merge.searchSubmit}
              </SubmitButton>
            </form>
            {found &&
              (choices.length === 0 ? (
                <p className="rounded-xl bg-muted p-3 text-sm">{text.merge.noMatch}</p>
              ) : (
                <ul className="flex flex-col">
                  {choices.map((a) => (
                    <li key={a.athleteId} className="border-b border-border last:border-b-0">
                      <Link
                        href={`${here}?garder=${encodeURIComponent(a.slug)}#fusion`}
                        className="flex min-h-11 items-center break-words py-2 font-semibold text-brand dark:text-secondary"
                      >
                        {text.merge.choose(a.name, a.countryCode, messages.events.gender[a.gender])}
                      </Link>
                    </li>
                  ))}
                </ul>
              ))}
          </>
        )}
      </section>

      <section aria-labelledby="delete-title" className={card}>
        <h2 id="delete-title" className="font-bold">
          {text.deletion.title}
        </h2>
        {uses.length > 0 ? (
          <div className="text-sm">
            <p className="font-semibold">{text.deletion.blocked}</p>
            <ul className="list-disc pl-5">
              {uses.map((use) => (
                <li key={use}>{text.deletion.uses[use]}</li>
              ))}
            </ul>
          </div>
        ) : (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
              {text.deletion.ask}
            </summary>
            <form action={deleteAthleteAction} className="flex flex-col gap-2">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="athleteId" value={file.athleteId} />
              <p className="text-sm text-muted-foreground">{text.deletion.hint}</p>
              <SubmitButton variant="outline" pendingLabel={text.deletion.deleting}>
                {text.deletion.confirm}
              </SubmitButton>
            </form>
          </details>
        )}
      </section>
    </>
  );
}
