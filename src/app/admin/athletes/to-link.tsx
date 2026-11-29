import Link from "next/link";

import type { WikidataReview } from "@/application/edit-athlete";
import { SubmitButton } from "@/components/account/submit-button";
import { flagOf } from "@/domain/flag";

import { messages } from "../../messages.fr";
import { linkWikidataAction, markAbsentFromWikidataAction } from "./actions";

const SHOWN = 20;

/** The Wikidata page of an item (`Q…`). */
export const wikidataUrl = (item: string) => `https://www.wikidata.org/wiki/${item}`;

const day = (iso: string) => iso.split("-").reverse().join("/");

/** The athletes the script could not link alone: the admin picks the right item, or none (#1196). */
export function AthletesToLink({ athletes }: { athletes: WikidataReview[] }) {
  if (athletes.length === 0) return null;
  return (
    <section
      aria-labelledby="to-link-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="to-link-title" className="font-bold">
        {messages.adminAthletes.toLink}{" "}
        <span className="text-sm font-semibold text-muted-foreground">
          {messages.adminAthletes.toLinkCount(athletes.length)}
        </span>
      </h2>
      <p className="text-sm text-muted-foreground">{messages.adminAthletes.toLinkHint}</p>
      {athletes.slice(0, SHOWN).map((a) => (
        <article
          key={a.athleteId}
          aria-label={a.name}
          className="flex flex-col gap-2 border-t border-border pt-3"
        >
          <Link
            href={`/admin/athletes/${a.slug}`}
            className="flex min-h-11 items-center gap-2 font-semibold"
          >
            <span aria-hidden="true">{flagOf(a.countryCode)}</span>
            <span className="min-w-0 break-words">{a.name}</span>
            <span className="text-xs text-muted-foreground">{a.countryCode}</span>
          </Link>
          {a.candidates.length === 0 && (
            <p className="text-sm text-muted-foreground">{messages.adminAthletes.noCandidate}</p>
          )}
          <ul className="flex flex-col gap-2">
            {a.candidates.map((c) => (
              <li key={c.wikidataId} className="flex flex-col gap-2 rounded-xl bg-muted p-3">
                <p className="break-words font-semibold">{c.label}</p>
                {c.description && <p className="break-words text-sm">{c.description}</p>}
                <p className="text-sm text-muted-foreground">
                  {c.birthDate && `${messages.adminAthletes.candidateBorn(day(c.birthDate))} · `}
                  {c.countryCode && (
                    <>
                      <span aria-hidden="true">{flagOf(c.countryCode)}</span> {c.countryCode} ·{" "}
                    </>
                  )}
                  <span className="font-mono">{c.wikidataId}</span>
                </p>
                <a
                  href={wikidataUrl(c.wikidataId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={messages.adminAthletes.openWikidata(c.label)}
                  className="inline-flex min-h-11 items-center self-start font-semibold text-brand underline dark:text-secondary"
                >
                  {messages.adminAthletes.wikidata} ↗
                </a>
                <form action={linkWikidataAction}>
                  <input type="hidden" name="slug" value={a.slug} />
                  <input type="hidden" name="from" value="list" />
                  <input type="hidden" name="athleteId" value={a.athleteId} />
                  <input type="hidden" name="wikidataId" value={c.wikidataId} />
                  <SubmitButton
                    pendingLabel={messages.adminAthletes.linking}
                    ariaLabel={`${messages.adminAthletes.itsHim} : ${c.label}, ${a.name}`}
                    className="min-h-11 w-full"
                  >
                    {messages.adminAthletes.itsHim}
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
          <form action={markAbsentFromWikidataAction}>
            <input type="hidden" name="slug" value={a.slug} />
            <input type="hidden" name="from" value="list" />
            <input type="hidden" name="athleteId" value={a.athleteId} />
            <SubmitButton
              variant="outline"
              pendingLabel={messages.adminAthletes.marking}
              ariaLabel={`${messages.adminAthletes.notInWikidata} : ${a.name}`}
              className="min-h-11 w-full"
            >
              {messages.adminAthletes.notInWikidata}
            </SubmitButton>
          </form>
        </article>
      ))}
      {athletes.length > SHOWN && (
        <p className="text-sm text-muted-foreground">
          {messages.adminAthletes.toLinkMore(SHOWN, athletes.length)}
        </p>
      )}
    </section>
  );
}
