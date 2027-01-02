import Link from "next/link";
import { notFound } from "next/navigation";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  athletePriceSuggestion,
  getAthleteFile,
  getAthleteParticipation,
} from "@/application/list-athletes";
import {
  listRecordGaps,
  type AthleteFile,
  type FileRecord,
  type RecordGap,
} from "@/application/edit-athlete";
import { getManagerRules } from "@/application/manager-rules";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { ATHLETE_CONDITIONS } from "@/domain/manager-price";
import { seasonName } from "@/domain/season";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseManagerRuleRepository,
  worldAthleticsPageUrl,
} from "@/infra";

import { currentDay } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminBand } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import {
  editAthleteAction,
  editDisciplineAction,
  removeVariantAction,
  setManagerProfileAction,
  setPriceAction,
  setRecordAction,
  linkWorldAthleticsAction,
  markAbsentFromWorldAthleticsAction,
  unlinkWikidataAction,
  unlinkWorldAthleticsAction,
} from "../actions";
import { wikidataUrl } from "../to-link";
import { AthleteCleanup } from "./cleanup";
import { AthleteRaces } from "./races";
import { RecordGapBox, RecordSourceLine } from "./record-gap";

const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";
const button = "min-h-11 rounded-full px-4 text-sm font-bold";

async function load(slug: string, client: Awaited<ReturnType<typeof adminOnly>>["client"]) {
  try {
    const [file, disciplines, rules] = await Promise.all([
      getAthleteFile({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({ slug }),
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      // Without the rules, the page still works: it only misses the suggested price.
      getManagerRules({ rules: createSupabaseManagerRuleRepository(client) })
        .execute()
        .catch(() => null),
    ]);
    const pricing = rules?.rules.pricing;
    // Without the participation, the suggestion reads the athlete as new (no race known).
    const participation = await getAthleteParticipation({
      athletes: createSupabaseAthleteAdminRepository(client),
    })
      .execute({ athleteId: file.athleteId })
      .catch(() => ({ seasons: [], currentSeason: 0, gamesPlayed: 0 }));
    const suggestion = pricing
      ? athletePriceSuggestion({ file, disciplines, pricing, participation, today: currentDay() })
      : null;
    const penalty = pricing ? Math.round(pricing.oldMarkPenalty * 100) : 0;
    // Without the gaps (#1319), the page still works: it only shows none.
    const gaps: RecordGap[] = await listRecordGaps({
      athletes: createSupabaseAthleteAdminRepository(client),
    })
      .execute({ athleteId: file.athleteId })
      .catch(() => []);
    return { file, disciplines, suggestion, penalty, gaps };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "ATHLETE_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

export default async function AdminAthletePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    enregistre?: string;
    erreur?: string;
    fusion?: string;
    garder?: string;
    fusionne?: string;
    ecart?: string;
    discipline?: string;
    kind?: string;
  }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const { enregistre, erreur, fusion, garder, fusionne, ecart, discipline, kind } =
    await searchParams;
  // The gap the admin just settled, for its message and « Annuler » (#1319).
  const settled = (gap: RecordGap) =>
    !erreur && gap.discipline === discipline && gap.kind === kind
      ? ecart === "keep" || ecart === "take" || ecart === "reopen"
        ? ecart
        : null
      : null;
  const error = erreur && erreur in messages.errors ? messages.errors[erreur as ErrorCode] : null;
  const loaded = await load(slug, client);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <AdminBand />
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-4">
        <Link
          href="/admin/athletes"
          className="inline-flex min-h-11 items-center self-start font-semibold text-brand dark:text-secondary"
        >
          ‹ {messages.adminAthletes.title}
        </Link>
        {loaded === "error" ? (
          <ErrorNotice
            retryHref={`/admin/athletes/${slug}`}
            message={messages.errors.ATHLETES_UNAVAILABLE}
          />
        ) : (
          <>
            <h1 className="font-display text-3xl font-extrabold leading-tight">
              {loaded.file.name}
            </h1>
            {error && (
              <p
                role="alert"
                className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
              >
                {error}
              </p>
            )}
            {loaded.gaps.some((g) => g.settled === null) && (
              <p className="flex items-center gap-2 rounded-2xl border-2 border-game-gold-stroke bg-game-gold/15 px-3.5 py-3 text-sm font-semibold">
                {messages.adminAthletes.recordGap.count(
                  loaded.gaps.filter((g) => g.settled === null).length,
                )}
              </p>
            )}
            {(enregistre || fusionne) && !error && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {fusionne ? messages.adminAthletes.merge.merged : messages.adminAthletes.saved}
              </p>
            )}

            <form
              action={editAthleteAction}
              className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
            >
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
              <h2 className="font-bold">{messages.adminAthletes.identity}</h2>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {messages.adminAthletes.name}
                <input name="name" defaultValue={loaded.file.name} className={field} />
              </label>
              <div className="flex gap-3">
                <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                  {messages.import.country}
                  <input
                    name="countryCode"
                    defaultValue={loaded.file.countryCode}
                    maxLength={3}
                    className={`${field} font-mono uppercase`}
                  />
                </label>
                <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                  {messages.adminAthletes.gender}
                  <select name="gender" defaultValue={loaded.file.gender} className={field}>
                    {(["F", "M", "X"] as const).map((g) => (
                      <option key={g} value={g}>
                        {messages.events.gender[g]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button type="submit" className={`${button} bg-primary text-primary-foreground`}>
                {messages.disciplines.save}
              </button>
            </form>

            <NameVariants slug={slug} file={loaded.file} />

            <section
              aria-labelledby="wikidata-title"
              className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
            >
              <h2 id="wikidata-title" className="font-bold">
                {messages.adminAthletes.wikidata}
              </h2>
              <p className="text-sm">
                {messages.adminAthletes.wikidataStatus[loaded.file.wikidataStatus]}
                {loaded.file.wikidataId && (
                  <>
                    {" · "}
                    <a
                      href={wikidataUrl(loaded.file.wikidataId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center font-game tabular-nums font-semibold text-brand underline dark:text-secondary"
                    >
                      {loaded.file.wikidataId} ↗
                    </a>
                  </>
                )}
              </p>
              {loaded.file.wikidataStatus === "to_review" && (
                <Link
                  href="/admin/athletes"
                  className="inline-flex min-h-11 items-center self-start font-semibold text-brand underline dark:text-secondary"
                >
                  {messages.adminAthletes.wikidataToReviewHint}
                </Link>
              )}
              {loaded.file.wikidataStatus === "linked" && (
                <form action={unlinkWikidataAction}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                  <SubmitButton
                    variant="outline"
                    pendingLabel={messages.adminAthletes.unlinking}
                    className="min-h-11 w-full"
                  >
                    {messages.adminAthletes.unlink}
                  </SubmitButton>
                </form>
              )}
            </section>

            <WorldAthleticsLink slug={slug} file={loaded.file} />

            <section
              aria-labelledby="manager-price-title"
              className="flex flex-col gap-4 rounded-card border border-border bg-card p-3.5"
            >
              <h2 id="manager-price-title" className="font-bold">
                {messages.adminAthletes.managerPrice}
              </h2>
              <form action={setPriceAction} className="flex flex-col gap-2">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                <p className="text-sm text-muted-foreground">
                  {messages.adminAthletes.managerPriceHint}
                </p>
                <div className="flex items-end gap-2">
                  <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                    {messages.adminAthletes.managerPriceLabel}
                    <input
                      name="price"
                      defaultValue={loaded.file.managerPrice ?? ""}
                      inputMode="numeric"
                      className={`${field} font-mono`}
                    />
                  </label>
                  <button type="submit" className={`${button} bg-primary text-primary-foreground`}>
                    {messages.disciplines.save}
                  </button>
                </div>
              </form>
              {loaded.suggestion ? (
                <form
                  action={setPriceAction}
                  className="flex flex-col gap-2 rounded-xl bg-muted p-3"
                >
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                  <input type="hidden" name="price" value={loaded.suggestion.price} />
                  <p className="font-bold">
                    {messages.adminAthletes.suggestedPrice(loaded.suggestion.price)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {messages.adminAthletes.suggestedBasis[loaded.suggestion.basis](
                      loaded.suggestion.mark,
                      loaded.suggestion.points,
                      loaded.penalty,
                    )}{" "}
                    {loaded.file.condition !== "fit" && messages.adminAthletes.suggestedFactors}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {messages.adminAthletes.suggestedLevel(
                      Math.round(loaded.suggestion.levelPrice * 10) / 10,
                    )}{" "}
                    {messages.adminAthletes.suggestedParticipation(
                      loaded.suggestion.participation.rate === null
                        ? null
                        : Math.round(loaded.suggestion.participation.rate * 100),
                      loaded.suggestion.participation.seasons.map(seasonName),
                      Math.round(loaded.suggestion.participation.factor * 100) / 100,
                    )}
                  </p>
                  {loaded.suggestion.price !== loaded.file.managerPrice && (
                    <SubmitButton
                      variant="outline"
                      pendingLabel={messages.adminAthletes.takingSuggestedPrice}
                    >
                      {messages.adminAthletes.takeSuggestedPrice}
                    </SubmitButton>
                  )}
                </form>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {messages.adminAthletes.noSuggestedPrice}
                </p>
              )}
              <form action={setManagerProfileAction} className="flex flex-col gap-2">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  {messages.adminAthletes.condition}
                  <select name="condition" defaultValue={loaded.file.condition} className={field}>
                    {ATHLETE_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {messages.adminAthletes.conditions[c]}
                      </option>
                    ))}
                  </select>
                </label>
                <SubmitButton variant="outline" pendingLabel={messages.adminAthletes.savingProfile}>
                  {messages.adminAthletes.saveProfile}
                </SubmitButton>
              </form>
            </section>

            <AthleteRaces client={client} file={loaded.file} slug={slug} />

            <section aria-labelledby="disciplines-title" className="flex flex-col gap-3">
              <h2 id="disciplines-title" className="text-sm font-boldr text-muted-foreground">
                {messages.adminAthletes.disciplines}
              </h2>
              <p className="text-xs text-muted-foreground">
                {messages.adminAthletes.recordsLegend}
              </p>
              {loaded.file.disciplines.length === 0 && (
                <p className="rounded-card bg-muted p-4 text-sm">
                  {messages.adminAthletes.noDiscipline}
                </p>
              )}
              {loaded.file.suggestedDisciplines.length > 0 && (
                <div className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5">
                  <h3 className="font-bold">{messages.adminAthletes.suggestedDisciplines}</h3>
                  <p className="text-sm text-muted-foreground">
                    {messages.adminAthletes.suggestedDisciplinesHint}
                  </p>
                  {loaded.file.suggestedDisciplines.map((discipline) => (
                    <form key={discipline} action={editDisciplineAction}>
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                      <input type="hidden" name="discipline" value={discipline} />
                      <input type="hidden" name="action" value="add" />
                      <SubmitButton variant="outline" pendingLabel={messages.adminAthletes.linking}>
                        {messages.adminAthletes.takeDiscipline(discipline)}
                      </SubmitButton>
                    </form>
                  ))}
                </div>
              )}
              {loaded.file.disciplines.map((d) => {
                const record = (kind: "pr" | "sb") =>
                  loaded.file.records.find((r) => r.discipline === d.discipline && r.kind === kind);
                return (
                  <div
                    key={d.discipline}
                    className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold">
                        {d.discipline}
                        {d.isPrimary && (
                          <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-ink">
                            {messages.adminAthletes.main}
                          </span>
                        )}
                      </h3>
                      <form action={editDisciplineAction} className="flex gap-1">
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                        <input type="hidden" name="discipline" value={d.discipline} />
                        {!d.isPrimary && (
                          <button
                            name="action"
                            value="main"
                            className={`${button} border border-border`}
                          >
                            {messages.adminAthletes.makeMain}
                          </button>
                        )}
                        <button
                          name="action"
                          value="remove"
                          aria-label={messages.adminAthletes.remove(d.discipline)}
                          className={`${button} text-muted-foreground`}
                        >
                          ✕
                        </button>
                      </form>
                    </div>
                    {loaded.gaps
                      .filter((g) => g.discipline === d.discipline)
                      .map((gap) => (
                        <RecordGapBox
                          key={gap.kind}
                          slug={slug}
                          athleteId={loaded.file.athleteId}
                          gap={gap}
                          current={record(gap.kind)?.mark ?? null}
                          justSettled={settled(gap)}
                        />
                      ))}
                    <form action={setRecordAction} className="flex flex-col gap-2">
                      <input type="hidden" name="slug" value={slug} />
                      <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                      <input type="hidden" name="discipline" value={d.discipline} />
                      {(["pr", "sb"] as const).map((kind) => (
                        <div key={kind} className="flex flex-col gap-1">
                          <div className="flex gap-2">
                            <label className="flex flex-1 flex-col gap-1 text-xs font-semibold">
                              {messages.athlete[kind]}
                              <input
                                name={`${kind}Mark`}
                                aria-label={messages.adminAthletes.mark(
                                  messages.athlete[kind],
                                  d.discipline,
                                )}
                                defaultValue={record(kind)?.mark ?? ""}
                                inputMode="decimal"
                                className={`${field} font-mono`}
                              />
                            </label>
                            <label className="flex w-40 flex-col gap-1 text-xs font-semibold">
                              {messages.adminAthletes.date}
                              <input
                                type="date"
                                name={`${kind}Date`}
                                defaultValue={shownDay(record(kind))}
                                className={field}
                              />
                            </label>
                          </div>
                          <RecordSourceLine record={record(kind)} />
                        </div>
                      ))}
                      <button
                        type="submit"
                        className={`${button} bg-primary text-primary-foreground`}
                      >
                        {messages.adminAthletes.saveRecords(d.discipline)}
                      </button>
                    </form>
                  </div>
                );
              })}
              {loaded.file.records.some((r) => r.source) && (
                <p className="text-xs text-muted-foreground">
                  {messages.adminAthletes.recordGap.order}
                </p>
              )}
              <form action={editDisciplineAction} className="flex items-end gap-2">
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="athleteId" value={loaded.file.athleteId} />
                <input type="hidden" name="action" value="add" />
                <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                  {messages.adminAthletes.addDiscipline}
                  <select name="discipline" className={field} defaultValue="">
                    <option value="" disabled>
                      {messages.adminAthletes.choose}
                    </option>
                    {loaded.disciplines
                      .filter(
                        (d) => !loaded.file.disciplines.some((own) => own.discipline === d.name),
                      )
                      .map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
                <button type="submit" className={`${button} border-2 border-border`}>
                  {messages.startList.addOne}
                </button>
              </form>
            </section>

            <AthleteCleanup
              client={client}
              file={loaded.file}
              slug={slug}
              query={(fusion ?? "").slice(0, 60)}
              keepSlug={(garder ?? "").slice(0, 120)}
            />
          </>
        )}
      </div>
    </main>
  );
}

/**
 * The day the form shows for a record: none for a mark of a start list PDF (#3370), whose day only
 * says when the PDF was read. Sent back empty and unchanged, the mark keeps its source and its day.
 */
function shownDay(record: FileRecord | undefined): string {
  return record?.source === "start_list" ? "" : (record?.date ?? "");
}

/** The other spellings the imports recognise, each with « Retirer » (#3344); nothing without one. */
function NameVariants({
  slug,
  file,
}: {
  slug: string;
  file: Pick<AthleteFile, "athleteId" | "variants">;
}) {
  const text = messages.adminAthletes.variants;
  if (!file.variants) return null;
  return (
    <section
      aria-labelledby="variants-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="variants-title" className="font-bold">
        {text.title}
      </h2>
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <ul className="flex flex-col gap-2">
        {file.variants.map((name) => (
          <li key={name}>
            <form action={removeVariantAction} className="flex items-center justify-between gap-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="athleteId" value={file.athleteId} />
              <input type="hidden" name="variant" value={name} />
              <span className="min-w-0 wrap-anywhere font-semibold">{name}</span>
              <SubmitButton
                variant="outline"
                pendingLabel={text.removing}
                ariaLabel={text.removeLabel(name)}
                className="min-h-11 shrink-0"
              >
                {text.remove}
              </SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The link to the World Athletics page (#1392): the page linked, or the address the admin pastes;
 * « Défaire le lien » takes away the records it gave, « Pas de fiche » stops the script reading
 * the athlete.
 */
function WorldAthleticsLink({
  slug,
  file,
}: {
  slug: string;
  file: Pick<AthleteFile, "athleteId" | "name" | "worldAthleticsStatus" | "worldAthleticsId">;
}) {
  const text = messages.adminAthletes.worldAthletics;
  const status = file.worldAthleticsStatus;
  return (
    <section
      aria-labelledby="world-athletics-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="world-athletics-title" className="font-bold">
        {text.title}
      </h2>
      <p className="text-sm">{text.status[status]}</p>
      {file.worldAthleticsId ? (
        <>
          <a
            href={worldAthleticsPageUrl(file.worldAthleticsId)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={text.openLabel(file.name)}
            className="inline-flex min-h-11 items-center self-start font-semibold text-brand underline dark:text-secondary"
          >
            {text.open} <span className="ml-1 font-game tabular-nums">{file.worldAthleticsId}</span>
          </a>
          <form action={unlinkWorldAthleticsAction}>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="athleteId" value={file.athleteId} />
            <SubmitButton
              variant="outline"
              pendingLabel={messages.adminAthletes.unlinking}
              className="min-h-11 w-full"
            >
              {messages.adminAthletes.unlink}
            </SubmitButton>
          </form>
        </>
      ) : (
        <>
          {status === "to_review" && (
            <Link
              href="/admin/athletes"
              className="inline-flex min-h-11 items-center self-start font-semibold text-brand underline dark:text-secondary"
            >
              {text.toReviewHint}
            </Link>
          )}
          <form action={linkWorldAthleticsAction} className="flex flex-col gap-2">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="athleteId" value={file.athleteId} />
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {text.idLabel}
              <input
                name="worldAthleticsId"
                required
                maxLength={300}
                inputMode="url"
                autoComplete="off"
                className={field}
              />
            </label>
            <p className="text-sm text-muted-foreground">{text.idHint}</p>
            <SubmitButton pendingLabel={messages.adminAthletes.linking} className="min-h-11 w-full">
              {text.save}
            </SubmitButton>
          </form>
          {status !== "absent" && (
            <form action={markAbsentFromWorldAthleticsAction}>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="athleteId" value={file.athleteId} />
              <SubmitButton
                variant="outline"
                pendingLabel={messages.adminAthletes.marking}
                className="min-h-11 w-full"
              >
                {text.absent}
              </SubmitButton>
            </form>
          )}
        </>
      )}
    </section>
  );
}
