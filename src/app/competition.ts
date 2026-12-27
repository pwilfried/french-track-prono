import { cache } from "react";

import type { CompetitionSummary } from "@/application/create-competition";
import { UseCaseError } from "@/application/errors";
import { readMyLeagues, type League } from "@/application/leagues";
import { listCompetitions } from "@/application/list-competitions";
import { getSeasonCutover } from "@/application/season";
import { competitionDay, competitionsForPlayer, featuredCompetition } from "@/domain/competition";
import {
  competitionSeason,
  displayedSeason,
  ALL_SEASONS,
  rankingSeasons,
  seasonChoice,
  seasonOf,
  seasonState,
} from "@/domain/season";
import {
  createPublicSupabaseClient,
  createSupabaseLeagueRepository,
  createSupabaseSeasonRepository,
} from "@/infra";

import { messages } from "./messages.fr";
import { publicCompetitions } from "./public-data";
import { getCurrentUser, getSessionClient } from "./session";

/** The competition a page shows, with its French place line ("Budapest, 11–13 sept. 2026"). */
export type ShownCompetition = CompetitionSummary & { place: string };

const shown = (c: CompetitionSummary): ShownCompetition => ({
  ...c,
  place: [c.city, messages.competition.dates(c.startsOn, c.endsOn)].filter(Boolean).join(", "),
});

/** Colours of the « Internationale » / « Française » chip. */
export const SCOPE_CHIP = {
  international: "bg-brand-soft text-brand-ink",
  france: "bg-primary-soft text-primary-ink",
} as const;

/** Today as YYYY-MM-DD (UTC), the format of competition dates. */
export const currentDay = () => new Date().toISOString().slice(0, 10);

/** Today's competition day, Paris time (#551): rankings move from one to the next. */
export const currentCompetitionDay = () => competitionDay(new Date().toISOString());

/**
 * Every competition (public read, kept across requests: see public-data.ts), the coming ones
 * first; empty lists when they cannot be read.
 */
export const loadCompetitions = cache(
  async (): Promise<{ coming: ShownCompetition[]; past: ShownCompetition[] }> => {
    try {
      const lists = await listCompetitions({
        competitions: publicCompetitions(),
      }).execute({ today: currentDay() });
      return { coming: lists.coming.map(shown), past: lists.past.map(shown) };
    } catch (error) {
      if (error instanceof UseCaseError) return { coming: [], past: [] };
      throw error;
    }
  },
);

/** The competition of an address (`/competitions/<slug>`); null when there is none to show. */
export async function findCompetition(slug: string): Promise<ShownCompetition | null> {
  const { coming, past } = await loadCompetitions();
  return [...coming, ...past].find((c) => c.slug === slug) ?? null;
}

/** Shown when no competition can be read: the pages then tell their own error. */
const FALLBACK: ShownCompetition = {
  slug: "ultimate-championship-2026",
  name: messages.app.name,
  scope: "international",
  venue: "outdoor",
  level: null,
  city: null,
  countryCode: null,
  startsOn: "2026-09-11",
  endsOn: "2026-09-13",
  events: 0,
  finals: 0,
  entered: 0,
  withResults: 0,
  featured: false,
  finalEvents: [],
  firstLockAt: null,
  draft: false,
  place: "",
};

/**
 * The competition a page follows: the one asked for (`slug`), else the one set by COMPETITION_SLUG
 * (server environment, used to pin the tests), else the next one by date.
 */
export const currentCompetition = cache(async (slug?: string): Promise<ShownCompetition> => {
  const { coming, past } = await loadCompetitions();
  const all = [...coming, ...past];
  const asked = slug ?? process.env.COMPETITION_SLUG;
  return (
    (asked ? all.find((c) => c.slug === asked) : undefined) ??
    featuredCompetition(all, currentDay()) ??
    FALLBACK
  );
});

/** The cutover of the athletics season (#1225), read once per request; 1 October if unreadable. */
export const loadSeasonCutover = cache(() =>
  getSeasonCutover({
    seasons: createSupabaseSeasonRepository(createPublicSupabaseClient()),
  }).execute(),
);

/** The athletics season of today, Paris time (#1225). */
export async function currentSeason(): Promise<number> {
  return seasonOf(currentCompetitionDay(), await loadSeasonCutover());
}

/**
 * The season the rankings and the profile add up (#1225): the latest one with a result, see
 * `displayedSeason` of the domain.
 */
export async function rankingSeason(
  competitions: { endsOn: string; withResults: number }[],
): Promise<number> {
  return displayedSeason(competitions, currentCompetitionDay(), await loadSeasonCutover());
}

/**
 * The season a ranking shows and the seasons its picker offers (#1963): the one asked in the
 * address (`?saison=`) when offered, else the default `rankingSeason`; `asked` is set only when
 * the address names a season offered, or the total of all seasons (`cumulative`: « Général » and
 * the profile), so links keep it; `added`: the seasons the ranking adds up.
 */
export async function chosenRankingSeason(
  competitions: { endsOn: string; withResults: number }[],
  asked: string | undefined,
  options: { cumulative?: boolean } = {},
): Promise<{
  season: number;
  asked: number | typeof ALL_SEASONS | undefined;
  added: number[];
  offered: { season: number; state: "current" | "over" | "coming" }[];
}> {
  const today = currentCompetitionDay();
  const cutover = await loadSeasonCutover();
  const seasons = rankingSeasons(competitions, today, cutover);
  const choice = seasonChoice(asked, seasons, { cumulative: options.cumulative ?? false });
  return {
    season: choice.season,
    asked: choice.asked ?? undefined,
    added: choice.added,
    offered: seasons.map((season) => ({ season, state: seasonState(season, today, cutover) })),
  };
}

/**
 * The competitions of a season, or of the seasons given (the total of all seasons, #1963), by the
 * season of their last day (#1225).
 */
export async function competitionsOfSeason<T extends { endsOn: string }>(
  competitions: T[],
  season: number | readonly number[],
): Promise<T[]> {
  const cutover = await loadSeasonCutover();
  const seasons: readonly number[] = typeof season === "number" ? [season] : season;
  return competitions.filter((c) => seasons.includes(competitionSeason(c, cutover)));
}

/**
 * Every competition of the shown season, or of the seasons given (the profile and its card add
 * them up, #1963), else the current one.
 */
export async function seasonCompetitionSlugs(
  season?: number | readonly number[],
): Promise<string[]> {
  const { coming, past } = await loadCompetitions();
  const all = [...coming, ...past];
  const slugs = (await competitionsOfSeason(all, season ?? (await rankingSeason(all)))).map(
    (c) => c.slug,
  );
  return slugs.length ? slugs : [(await currentCompetition()).slug];
}

/** The signed-in player's leagues, by name; "error" when they cannot be read (#1882). */
export const loadMyLeaguesState = cache(async (): Promise<League[] | "error"> => {
  const user = await getCurrentUser();
  if (!user) return [];
  return readMyLeagues({ leagues: createSupabaseLeagueRepository(await getSessionClient()) });
});

/** The signed-in player's leagues, by name; empty for a visitor or when they cannot be read. */
export const loadMyLeagues = cache(async (): Promise<League[]> => {
  const leagues = await loadMyLeaguesState();
  return leagues === "error" ? [] : leagues;
});

/**
 * The competitions still to come, those of the player's leagues first (#352), and the one to show
 * by default: the next one of their leagues, unless COMPETITION_SLUG pins one for the tests.
 */
export const playerCompetitions = cache(async () => {
  const [lists, leagues] = await Promise.all([loadCompetitions(), loadMyLeagues()]);
  const choices = competitionsForPlayer(
    [...lists.coming, ...lists.past],
    leagues.flatMap((league) => league.competitionSlugs),
    currentDay(),
  );
  const preferred = process.env.COMPETITION_SLUG ? undefined : choices.mine[0]?.slug;
  return { ...choices, preferred };
});
