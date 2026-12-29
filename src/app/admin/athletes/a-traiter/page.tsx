import Link from "next/link";

import { mergeOrder } from "@/application/athlete-cleanup";
import { parsePassed, readAthleteQueue, type QueueCard } from "@/application/athlete-queue";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  athletePriceSuggestion,
  getAthleteFile,
  getAthleteParticipation,
} from "@/application/list-athletes";
import { listDisciplines } from "@/application/disciplines";
import { getManagerRules } from "@/application/manager-rules";
import { SubmitButton } from "@/components/account/submit-button";
import { MergeAthletes } from "@/components/admin/merge-athletes";
import { CountryFlag } from "@/components/athletes/country-flag";
import { ErrorNotice } from "@/components/error-notice";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseManagerRuleRepository,
} from "@/infra";

import { currentDay } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { wikidataUrl } from "../to-link";
import { queueAction } from "./actions";
import { singleParams } from "@/app/search-params";

const text = messages.adminAthletes.queue;

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

/** The price proposed for an athlete: the suggestion, else the floor (1 credit). */
async function proposedPrice(slug: string, client: Client) {
  const athletes = createSupabaseAthleteAdminRepository(client);
  try {
    const [file, disciplines, rules] = await Promise.all([
      getAthleteFile({ athletes }).execute({ slug }),
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      getManagerRules({ rules: createSupabaseManagerRuleRepository(client) })
        .execute()
        .catch(() => null),
    ]);
    const pricing = rules?.rules.pricing;
    if (!pricing) return null;
    const participation = await getAthleteParticipation({ athletes })
      .execute({ athleteId: file.athleteId })
      .catch(() => ({ seasons: [], currentSeason: 0, gamesPlayed: 0 }));
    return athletePriceSuggestion({
      file,
      disciplines,
      pricing,
      participation,
      today: currentDay(),
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return null;
  }
}

const primary = "min-h-12 w-full rounded-xl bg-primary px-4 font-bold text-primary-foreground";
const secondary = "min-h-12 w-full rounded-xl border-2 border-border px-4 font-bold";

/** A button that sends one change of the card. */
function Do({
  op,
  fields,
  label,
  primaryStyle,
  done,
  passed,
}: {
  op: string;
  fields: Record<string, string>;
  label: string;
  primaryStyle?: boolean;
  done: number;
  passed: string;
}) {
  return (
    <form action={queueAction}>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="done" value={done} />
      <input type="hidden" name="passed" value={passed} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton
        variant={primaryStyle ? "default" : "outline"}
        pendingLabel={text.doing}
        className={primaryStyle ? primary : secondary}
      >
        {label}
      </SubmitButton>
    </form>
  );
}

function Who({ name, countryCode }: { name: string; countryCode: string }) {
  return (
    <>
      <p className="mt-2 flex items-center gap-2 text-xs font-bold text-muted-foreground">
        <span aria-hidden="true">
          <CountryFlag code={countryCode} />
        </span>
        {countryCode}
      </p>
      <h2 className="break-words font-display text-3xl font-black uppercase leading-none">
        {name}
      </h2>
    </>
  );
}

async function Card({
  card,
  done,
  passed,
  client,
}: {
  card: QueueCard;
  done: number;
  passed: string;
  client: Client;
}) {
  const common = { done, passed };
  const box = "mt-3.5 flex flex-col gap-1.5 rounded-xl border border-border p-3";
  let who = { name: "", countryCode: "" };
  let slug = "";
  let context: string = text.ctx.duplicate;
  let body: React.ReactNode = null;
  let actions: React.ReactNode = null;

  if (card.kind === "to_link") {
    ({ name: who.name, countryCode: who.countryCode, slug } = card.athlete);
    context = text.ctx.to_link(card.review.candidates.length);
    body = (
      <div className={box}>
        <p className="text-sm font-semibold text-muted-foreground">{text.proposal.link}</p>
        {card.review.candidates.map((c, i) => (
          <p key={c.wikidataId}>
            <span className="font-bold">
              {i + 1}. {c.label}
            </span>{" "}
            <span className="break-words text-sm text-muted-foreground">
              {[
                c.description,
                c.birthDate &&
                  messages.adminAthletes.candidateBorn(c.birthDate.split("-").reverse().join("/")),
                c.countryCode,
              ]
                .filter(Boolean)
                .join(", ")}{" "}
              <a
                href={wikidataUrl(c.wikidataId)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={messages.adminAthletes.openWikidata(c.label)}
                className="font-semibold underline"
              >
                {c.wikidataId} ↗
              </a>
            </span>
          </p>
        ))}
      </div>
    );
    actions = (
      <>
        {card.review.candidates.slice(0, 3).map((c, i) => (
          <Do
            key={c.wikidataId}
            op="link"
            fields={{ athleteId: card.athlete.athleteId, wikidataId: c.wikidataId }}
            label={text.link(i + 1)}
            primaryStyle={i === 0}
            {...common}
          />
        ))}
        <Do
          op="absent"
          fields={{ athleteId: card.athlete.athleteId }}
          label={text.noneMatches}
          primaryStyle={card.review.candidates.length === 0}
          {...common}
        />
      </>
    );
  } else if (card.kind === "no_discipline") {
    ({ name: who.name, countryCode: who.countryCode, slug } = card.athlete);
    context = text.ctx.no_discipline;
    body =
      card.deduced.length > 0 ? (
        <div className={box}>
          <p className="text-sm font-semibold text-muted-foreground">{text.proposal.deduced}</p>
          {card.deduced.map((d) => (
            <p key={d} className="font-bold">
              {d}
            </p>
          ))}
        </div>
      ) : null;
    actions = card.deduced
      .slice(0, 1)
      .map((d) => (
        <Do
          key={d}
          op="discipline"
          fields={{ athleteId: card.athlete.athleteId, discipline: d }}
          label={text.take(d)}
          primaryStyle
          {...common}
        />
      ));
  } else if (card.kind === "duplicate") {
    const { a, b } = card.duplicate;
    const { keep, drop } = mergeOrder(card.duplicate);
    who = { name: keep.name, countryCode: keep.countryCode };
    slug = keep.slug;
    body = (
      <div className={box}>
        <p className="text-sm font-semibold text-muted-foreground">{text.proposal.duplicate}</p>
        <p>
          <span className="font-bold">{text.mergeKeeps(keep.name, keep.entries)}</span>
        </p>
        <p>
          <span className="font-bold">{text.mergeInto(drop.name, drop.entries)}</span>
        </p>
        <p className="text-sm text-muted-foreground">{text.mergeFinal}</p>
      </div>
    );
    actions = (
      <>
        <MergeAthletes
          key={drop.athleteId}
          keep={keep}
          drop={drop}
          fields={{ op: "merge", done: String(done), passed }}
          action={queueAction}
          className={primary}
        />
        <Do
          op="notDuplicate"
          fields={{ aId: a.athleteId, bId: b.athleteId }}
          label={text.notDuplicate}
          {...common}
        />
      </>
    );
  } else if (card.kind === "no_price") {
    ({ name: who.name, countryCode: who.countryCode, slug } = card.athlete);
    context = text.ctx.no_price;
    const suggestion = await proposedPrice(slug, client);
    const price = suggestion?.price ?? 1;
    body = (
      <div className={box}>
        <p className="text-sm font-semibold text-muted-foreground">{text.proposal.price}</p>
        <p>
          <span className="font-bold">{text.priceLine(price)}</span>{" "}
          <span className="text-sm text-muted-foreground">
            {suggestion
              ? text.priceBasis(suggestion.mark, suggestion.points)
              : text.priceBasisFloor}
          </span>
        </p>
      </div>
    );
    actions = (
      <Do
        op="price"
        fields={{ athleteId: card.athlete.athleteId, price: String(price) }}
        label={suggestion ? text.priceSuggested(price) : text.priceFloor(price)}
        primaryStyle
        {...common}
      />
    );
  } else if (card.kind === "record_gap") {
    ({ name: who.name, countryCode: who.countryCode, slug } = card.gap);
    context = text.ctx.record_gap(card.gap.discipline);
    const fields = {
      athleteId: card.gap.athleteId,
      discipline: card.gap.discipline,
      kind: card.gap.kind,
    };
    body = (
      <div className={box}>
        <p className="text-sm font-semibold text-muted-foreground">{text.proposal.gap}</p>
        <p className="font-bold">
          {text.sourceReads(
            messages.adminAthletes.recordGap.source[card.gap.source],
            card.gap.mark,
          )}
        </p>
      </div>
    );
    actions = (
      <>
        <Do op="keep" fields={fields} label={text.keep} primaryStyle {...common} />
        <Do op="take" fields={fields} label={text.takeValue(card.gap.mark)} {...common} />
      </>
    );
  } else {
    ({ name: who.name, countryCode: who.countryCode, slug } = card.athlete);
    context = text.ctx.no_record;
    body = <p className="mt-3 text-sm text-muted-foreground">{text.noRecordHint}</p>;
  }

  return (
    <>
      <section aria-label={who.name} aria-live="polite" className="mt-4 rounded-card bg-card p-4">
        <p className="text-sm font-bold text-accent-text">{text.kind[card.kind]}</p>
        <Who {...who} />
        <p className="mt-1.5 text-sm text-muted-foreground">{context}</p>
        {body}
        {actions && <div className="mt-3.5 flex flex-col gap-2">{actions}</div>}
      </section>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <Do op="skip" fields={{ key: card.key }} label={text.skip} {...common} />
        <Link
          href={`/admin/athletes/${slug}`}
          className="flex min-h-12 items-center justify-center rounded-xl border-2 border-border px-4 font-bold"
        >
          {text.openFile}
        </Link>
      </div>
    </>
  );
}

export default async function AthleteQueuePage({
  searchParams,
}: {
  searchParams: Promise<{
    fait?: string;
    passes?: string;
    athlete?: string;
    ok?: string;
    annuler?: string;
    erreur?: string;
  }>;
}) {
  const { client } = await adminOnly();
  const search = singleParams(await searchParams);
  const passed = parsePassed(search.passes);
  const done = Math.max(0, Math.min(Number(search.fait) || 0, 99_999));
  const error =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  let queue: Awaited<ReturnType<ReturnType<typeof readAthleteQueue>["execute"]>> | "error";
  try {
    queue = await readAthleteQueue({
      athletes: createSupabaseAthleteAdminRepository(client),
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute({ passed, focus: search.athlete });
  } catch (e) {
    if (!(e instanceof UseCaseError)) throw e;
    queue = "error";
  }
  const total = queue === "error" ? done : done + queue.remaining;
  const percent = total === 0 ? 100 : Math.round((done * 100) / total);
  const doneKey =
    search.ok && search.ok in text.done ? (search.ok as keyof typeof text.done) : null;
  const passedParam = passed.join(",");

  return (
    <AdminShell
      title={text.title}
      section="athletes"
      back={{ href: "/admin/athletes", label: text.back }}
    >
      <div className="flex items-center gap-2.5">
        <div
          role="progressbar"
          aria-label={text.title}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-2 flex-1 overflow-hidden rounded bg-muted"
        >
          <div className="h-2 bg-secondary" style={{ width: `${percent}%` }} />
        </div>
        <span className="text-sm text-muted-foreground">{text.progress(done, total)}</span>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
        >
          {error}
        </p>
      )}
      {doneKey && !error && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 py-1 text-sm font-semibold text-success-text"
        >
          <span>{text.done[doneKey]}</span>
          {search.annuler && (
            <form action={queueAction}>
              <input type="hidden" name="op" value="undo" />
              <input type="hidden" name="undo" value={search.annuler} />
              <input type="hidden" name="done" value={done} />
              <input type="hidden" name="passed" value={passedParam} />
              <button type="submit" className="min-h-11 shrink-0 px-2 underline">
                {text.undo}
              </button>
            </form>
          )}
        </div>
      )}
      {queue === "error" ? (
        <ErrorNotice
          retryHref="/admin/athletes/a-traiter"
          message={messages.errors.ATHLETES_UNAVAILABLE}
        />
      ) : queue.card ? (
        <>
          {queue.onlyPassed && <p className="text-sm text-muted-foreground">{text.onlyPassed}</p>}
          <Card card={queue.card} done={done} passed={passedParam} client={client} />
        </>
      ) : (
        <section className="rounded-card bg-card p-5 text-center">
          <h2 className="font-display text-2xl font-black uppercase">{text.finished}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{text.finishedHint}</p>
          <Link
            href="/admin/athletes"
            className="mt-3.5 flex min-h-12 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground"
          >
            {text.backToList}
          </Link>
        </section>
      )}
      <p className="text-sm text-muted-foreground">{text.footer}</p>
    </AdminShell>
  );
}
