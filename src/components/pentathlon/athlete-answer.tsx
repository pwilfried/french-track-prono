"use client";

import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import { PENTATHLON_SEARCH_MAX, type PentathlonAthlete } from "@/application/pentathlon";
import { CountryFlag } from "@/components/athletes/country-flag";
import { reportError } from "@/lib/report-error";

import { ANSWER_TILE } from "./answer-tile";

const text = messages.pentathlon;
/** The search waits for a pause in the typing. */
const PAUSE_MS = 300;

export type SearchAthletes = (
  query: string,
) => Promise<{ athletes: PentathlonAthlete[]; error?: undefined } | { error: string }>;

/** The answer « an athlete »: the best known entered in the competition, or a search. */
export function AthleteAnswer({
  first,
  chosen,
  search,
  onChoose,
}: {
  /** The athletes shown before any search. */
  first: PentathlonAthlete[];
  /** The current answer, shown even when the list does not hold it. */
  chosen: { athleteId: string; name: string; countryCode: string } | null;
  search: SearchAthletes;
  onChoose: (athlete: PentathlonAthlete) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(first);
  const [state, setState] = useState<"idle" | "searching" | { error: string }>("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Only the last search asked is shown, whatever order the answers come back in. */
  const asked = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  function type(value: string) {
    setQuery(value);
    clearTimeout(timer.current);
    const mine = ++asked.current;
    if (!value.trim()) {
      setFound(first);
      setState("idle");
      return;
    }
    setState("searching");
    timer.current = setTimeout(async () => {
      const result = await search(value).catch((cause: unknown) => {
        reportError(cause, "pentathlon-search");
        return { error: messages.errors.ATHLETES_UNAVAILABLE };
      });
      if (mine !== asked.current) return;
      if (result.error !== undefined) {
        setState({ error: result.error });
      } else {
        setFound(result.athletes);
        setState("idle");
      }
    }, PAUSE_MS);
  }

  const listed: PentathlonAthlete[] =
    chosen && !query.trim() && !found.some((a) => a.athleteId === chosen.athleteId)
      ? [{ ...chosen, disciplines: [] }, ...found]
      : found;
  if (listed.length === 0 && !query.trim() && state === "idle") {
    return <p className="text-game-ink-soft">{text.noAthleteYet}</p>;
  }
  return (
    <div className="flex flex-col gap-2.5">
      <input
        type="search"
        value={query}
        maxLength={PENTATHLON_SEARCH_MAX}
        onChange={(event) => type(event.target.value)}
        aria-label={text.search}
        placeholder={text.searchHint}
        autoComplete="off"
        className="min-h-12 w-full rounded-xl border-2 border-game-edge-strong bg-game-card px-3.5 text-base text-game-ink placeholder:text-game-ink-soft focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
      />
      <p role="status" className="text-sm text-game-ink-soft empty:hidden">
        {state === "searching" ? text.searching : listed.length === 0 ? text.noAthlete : ""}
      </p>
      {typeof state === "object" && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {state.error}
        </p>
      )}
      <ul className="flex flex-col gap-2.5">
        {listed.map((athlete) => (
          <li key={athlete.athleteId}>
            <button
              type="button"
              aria-pressed={athlete.athleteId === chosen?.athleteId}
              onClick={() => onChoose(athlete)}
              className={`${ANSWER_TILE} w-full justify-start gap-3 text-left`}
            >
              <CountryFlag code={athlete.countryCode} />
              <span className="min-w-0 flex-1">
                <span className="block break-words">{athlete.name}</span>
                {athlete.disciplines.length > 0 && (
                  <span className="block text-sm font-normal text-game-ink-soft">
                    {athlete.disciplines.join(", ")}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
