"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { ConfirmWithdrawals } from "@/components/admin/confirm-withdrawals";
import { CountryFlag } from "@/components/athletes/country-flag";
import {
  MAX_START_LIST,
  searchAthletes,
  startListSuggestions,
  type DisciplineFit,
} from "@/domain/start-list";

import { saveStartListAction, type StartListActionState } from "../actions";

type Athlete = { athleteId: string; name: string; countryCode: string };
type Candidate = Athlete & { fit: DisciplineFit; entered: boolean };
type Chosen = Athlete & { seasonBest: string };

/** How many matches the search shows at once: enough to pick, short enough to stay on screen. */
const SHOWN = 8;
/** How many lines of a long list show at once (#3354), before « Voir plus ». */
const PAGE = 24;

/** « Voir plus (66) » under a long list; nothing once it is whole. */
function MoreButton({ left, onClick }: { left: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border bg-background px-6 text-sm font-bold"
    >
      {messages.startList.more(left)}
    </button>
  );
}

/**
 * Builds a start list: search an athlete by name (accents and case ignored), add them, type their
 * season best, remove them. Adding an athlete twice shows a message and adds nothing. A long list (a
 * marathon) shows its first lines, with a search of its own.
 */
export function StartListForm({
  eventId,
  slug,
  candidates,
  initial,
  discipline,
}: {
  eventId: string;
  slug: string;
  /** The event's discipline, to name its athletes. */
  discipline: string;
  /** Those who run the discipline first (see listStartListCandidates). */
  candidates: Candidate[];
  initial: Chosen[];
}) {
  const [state, action] = useActionState<StartListActionState, FormData>(saveStartListAction, {});
  const [chosen, setChosen] = useState<Chosen[]>(initial);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [chosenShown, setChosenShown] = useState(PAGE);
  const [offeredShown, setOfferedShown] = useState(PAGE);
  const [notice, setNotice] = useState<string | null>(null);
  const runners = candidates.filter((c) => c.fit !== "other");
  const searching = query.trim() !== "";
  // Without a search: the entered runners of the discipline. A search finds any athlete of the sex (#1812).
  const suggestions = startListSuggestions(candidates, query);
  const matches = suggestions.slice(0, searching ? SHOWN : offeredShown);
  const long = chosen.length > PAGE;
  // Each line keeps its number in the whole list, searched or not.
  const numbered = chosen.map((c, index) => ({ ...c, number: index + 1 }));
  const listed = long ? searchAthletes(numbered, filter) : numbered;
  const full = chosen.length >= MAX_START_LIST;

  const add = (athlete: Athlete) => {
    if (chosen.some((c) => c.athleteId === athlete.athleteId)) {
      setNotice(messages.startList.duplicate(athlete.name));
      return;
    }
    if (full) {
      setNotice(messages.startList.full);
      return;
    }
    setNotice(null);
    setChosen([...chosen, { ...athlete, seasonBest: "" }]);
  };

  return (
    <form action={action} className="flex flex-col gap-4 px-4">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="slug" value={slug} />
      <input
        type="hidden"
        name="entries"
        value={JSON.stringify(
          chosen.map((c) => ({ athleteId: c.athleteId, seasonBest: c.seasonBest })),
        )}
      />

      <section aria-labelledby="chosen-title" className="flex flex-col gap-2">
        <h2
          id="chosen-title"
          className="flex items-baseline justify-between text-sm font-boldr text-muted-foreground"
        >
          <span>{messages.startList.chosen}</span>
          <span className="font-game tabular-nums">
            {messages.startList.count(chosen.length, MAX_START_LIST)}
          </span>
        </h2>
        {long && (
          <input
            type="search"
            aria-label={messages.startList.filter}
            placeholder={messages.startList.filter}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            // Enter searches, it never saves the list.
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            autoComplete="off"
            className="min-h-12 rounded-xl border-2 border-border bg-card px-3.5 text-base"
          />
        )}
        {chosen.length === 0 ? (
          <p className="rounded-card bg-muted p-4 text-sm">{messages.startList.empty}</p>
        ) : listed.length === 0 ? (
          <p className="text-sm text-muted-foreground">{messages.startList.noMatch}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {listed.slice(0, chosenShown).map((c) => (
              <li
                key={c.athleteId}
                className="flex items-center gap-2 rounded-card border border-border bg-card p-2.5"
              >
                <span className="w-7 shrink-0 text-center font-game tabular-nums text-sm text-muted-foreground">
                  {c.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">{c.countryCode}</span>
                </span>
                <input
                  aria-label={messages.startList.seasonBest(c.name)}
                  placeholder={messages.startList.seasonBestPlaceholder}
                  value={c.seasonBest}
                  onChange={(e) =>
                    setChosen(
                      chosen.map((o) =>
                        o.athleteId === c.athleteId ? { ...o, seasonBest: e.target.value } : o,
                      ),
                    )
                  }
                  inputMode="decimal"
                  maxLength={12}
                  className="min-h-11 w-24 rounded-xl border-2 border-border bg-background px-2.5 font-mono text-base"
                />
                <button
                  type="button"
                  onClick={() => setChosen(chosen.filter((o) => o.athleteId !== c.athleteId))}
                  aria-label={messages.startList.remove(c.name)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-lg font-bold text-muted-foreground hover:bg-muted"
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
        <MoreButton
          left={listed.length - chosenShown}
          onClick={() => setChosenShown(chosenShown + PAGE)}
        />
      </section>

      <section aria-labelledby="search-title" className="flex flex-col gap-2">
        <h2 id="search-title" className="text-sm font-boldr text-muted-foreground">
          {messages.startList.add}
        </h2>
        <label htmlFor="athlete-search" className="sr-only">
          {messages.startList.search}
        </label>
        <input
          id="athlete-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={messages.startList.search}
          autoComplete="off"
          className="min-h-12 rounded-xl border-2 border-border bg-card px-3.5 text-base"
        />
        {notice && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {notice}
          </p>
        )}
        {!searching && (
          <p className="text-sm font-semibold">
            {runners.length > 0
              ? messages.startList.ofDiscipline(discipline, runners.length)
              : messages.startList.noneOfDiscipline(discipline)}
          </p>
        )}
        {runners.length === 0 && (
          <Link
            href="/admin/athletes"
            className="inline-flex min-h-11 items-center font-bold underline"
          >
            {messages.startList.toAthletes}
          </Link>
        )}
        {runners.length === 0 && !searching ? null : matches.length === 0 ? (
          <p className="text-sm text-muted-foreground">{messages.startList.noMatch}</p>
        ) : (
          <ul aria-label={messages.startList.matches} className="flex flex-col">
            {matches.map((athlete) => {
              const on = chosen.some((c) => c.athleteId === athlete.athleteId);
              return (
                <li key={athlete.athleteId} className="border-b border-border">
                  <button
                    type="button"
                    onClick={() => add(athlete)}
                    className="flex min-h-12 w-full items-center gap-3 py-2 text-left"
                  >
                    <span aria-hidden className="text-lg">
                      <CountryFlag code={athlete.countryCode} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold">{athlete.name}</span>
                      {athlete.fit === "other" ? (
                        <span className="block text-xs text-muted-foreground">
                          {messages.startList.noDiscipline(discipline)}
                        </span>
                      ) : null}
                      {!athlete.entered ? (
                        <span className="block text-xs text-muted-foreground">
                          {messages.startList.notEntered}
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={
                        on
                          ? "shrink-0 rounded-full bg-success/20 px-3 py-1.5 text-xs font-bold text-success-text"
                          : "shrink-0 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand-ink"
                      }
                    >
                      {on ? messages.startList.alreadyIn : messages.startList.addOne}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!searching && runners.length > 0 && (
          <MoreButton
            left={suggestions.length - offeredShown}
            onClick={() => setOfferedShown(offeredShown + PAGE)}
          />
        )}
      </section>

      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton pendingLabel={messages.startList.saving}>
        {messages.startList.save}
      </SubmitButton>
      <ConfirmWithdrawals toConfirm={state.toConfirm} />
    </form>
  );
}
