import Link from "next/link";

import type { WorldAthleticsReview } from "@/application/edit-athlete";
import { SubmitButton } from "@/components/account/submit-button";
import { CountryFlag } from "@/components/athletes/country-flag";
import { worldAthleticsPageUrl } from "@/infra";

import { messages } from "../../messages.fr";
import { linkWorldAthleticsAction, markAbsentFromWorldAthleticsAction } from "./actions";

const SHOWN = 20;

/**
 * The athletes the World Athletics script could not link alone (#1392): the admin opens the page,
 * links the right one in a tap, or says none matches (never read again).
 */
export function AthletesToLinkOnWorldAthletics({ athletes }: { athletes: WorldAthleticsReview[] }) {
  if (athletes.length === 0) return null;
  const text = messages.adminAthletes.worldAthletics;
  return (
    <section
      aria-labelledby="to-link-wa-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="to-link-wa-title" className="font-bold">
        {text.toLink}{" "}
        <span className="text-sm font-semibold text-muted-foreground">
          {messages.adminAthletes.toLinkCount(athletes.length)}
        </span>
      </h2>
      <p className="text-sm text-muted-foreground">{text.toLinkHint}</p>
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
            <span aria-hidden="true">
              <CountryFlag code={a.countryCode} />
            </span>
            <span className="min-w-0 break-words">{a.name}</span>
            <span className="text-xs text-muted-foreground">{a.countryCode}</span>
          </Link>
          <ul className="flex flex-col gap-2">
            {a.candidates.map((c) => (
              <li key={c.worldAthleticsId} className="flex flex-col gap-2 rounded-xl bg-muted p-3">
                <p className="break-words font-semibold">{c.name}</p>
                <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                  {c.countryCode && <span>{c.countryCode}</span>}
                  <span className="font-game tabular-nums">{c.worldAthleticsId}</span>
                </p>
                <a
                  href={worldAthleticsPageUrl(c.worldAthleticsId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={text.openLabel(c.name)}
                  className="inline-flex min-h-11 items-center self-start font-semibold text-brand underline dark:text-secondary"
                >
                  {text.open}
                </a>
                <form action={linkWorldAthleticsAction}>
                  <input type="hidden" name="slug" value={a.slug} />
                  <input type="hidden" name="from" value="list" />
                  <input type="hidden" name="athleteId" value={a.athleteId} />
                  <input type="hidden" name="worldAthleticsId" value={c.worldAthleticsId} />
                  <SubmitButton
                    pendingLabel={messages.adminAthletes.linking}
                    ariaLabel={text.linkLabel(c.worldAthleticsId, a.name)}
                    className="min-h-11 w-full"
                  >
                    {text.link}
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
          <form action={markAbsentFromWorldAthleticsAction}>
            <input type="hidden" name="slug" value={a.slug} />
            <input type="hidden" name="from" value="list" />
            <input type="hidden" name="athleteId" value={a.athleteId} />
            <SubmitButton
              variant="outline"
              pendingLabel={messages.adminAthletes.marking}
              ariaLabel={text.noneLabel(a.name)}
              className="min-h-11 w-full"
            >
              {text.none}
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
