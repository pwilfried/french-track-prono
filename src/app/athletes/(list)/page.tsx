import type { Metadata } from "next";
import Link from "next/link";

import { browseAthletes, type AthletePage } from "@/application/browse-athletes";
import { UseCaseError } from "@/application/errors";
import { AthleteFilters } from "@/components/athletes/athlete-filters";
import { AthleteRow } from "@/components/athletes/athlete-row";
import { AthletesEmpty } from "@/components/athletes/athletes-empty";
import { ErrorNotice } from "@/components/error-notice";
import { GameRail } from "@/components/my-predictions/game-rail";
import {
  activeFilterCount,
  athleteListHref,
  ATHLETES_PAGE_SIZE,
  MAX_ATHLETES_PAGE,
  NO_ATHLETE_FILTER,
  parseAthleteListParams,
} from "@/domain/athlete-list";
import { athleteHref } from "@/domain/redirect";
import { seasonName } from "@/domain/season";
import { createPublicSupabaseClient, createSupabaseAthleteDirectory } from "@/infra";

import { messages } from "../../messages.fr";
import { loadMyToDo, railDot } from "../../my-predictions-data";
import { getCurrentUser } from "../../session";

const text = messages.athletes;

export const metadata: Metadata = { title: text.title };

async function load(filters: ReturnType<typeof parseAthleteListParams>) {
  try {
    return await browseAthletes({
      athletes: createSupabaseAthleteDirectory(createPublicSupabaseClient()),
    }).execute(filters);
  } catch (error) {
    if (error instanceof UseCaseError) return "error" as const;
    throw error;
  }
}

const secondary =
  "flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-bold text-game-ink ring-1 ring-game-chip-line ring-inset";

/**
 * The Athletes view of the « Compétitions » tab (#1345): every athlete of the game with a Manager
 * price, searched, sorted and filtered in the database, 20 more at a time. Public: a visitor
 * reads it too; the rail shows for a signed-in player, as on « Compétitions ».
 */
export default async function AthletesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseAthleteListParams(await searchParams);
  const user = await getCurrentUser();
  const [page, toDo] = await Promise.all([load(filters), user ? loadMyToDo(user.userId) : null]);
  const here = athleteListHref(filters);
  const filtered = activeFilterCount(filters) > 0;

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col gap-3 pt-3 pb-6">
        <h1 className="sr-only">{text.title}</h1>
        {user && (
          <div className="px-4">
            <GameRail selected="athletes" toDo={railDot(toDo, new Date())} game />
          </div>
        )}
        {page === "error" ? (
          <div className="px-4">
            <ErrorNotice retryHref={here} message={text.unavailable} />
          </div>
        ) : (
          <Listing page={page} filters={filters} here={here} filtered={filtered} />
        )}
      </div>
    </main>
  );
}

function Listing({
  page,
  filters,
  here,
  filtered,
}: {
  page: AthletePage;
  filters: ReturnType<typeof parseAthleteListParams>;
  here: string;
  filtered: boolean;
}) {
  const season = seasonName(page.season);
  return (
    <>
      <div className="flex flex-col gap-2 px-4">
        <AthleteFilters key={here} filters={filters} season={season} />
        <p className="text-[13px] text-game-ink-soft" aria-live="polite">
          <span className="font-game text-[15px] font-bold text-game-ink tabular-nums">
            {page.total}
          </span>{" "}
          {text.countWord(page.total)}, {text.reference(season)}
        </p>
      </div>
      {page.items.length === 0 ? (
        <AthletesEmpty
          query={filters.query}
          clearSearchHref={athleteListHref({ ...filters, query: "", page: 1 })}
          removeFiltersHref={
            filtered
              ? athleteListHref({ ...NO_ATHLETE_FILTER, query: filters.query, sort: filters.sort })
              : null
          }
        />
      ) : (
        <>
          <p className="px-4 pb-1 text-[13px] text-game-ink-soft">{messages.markLegend}</p>
          <ul>
            {page.items.map((athlete) => (
              <li key={athlete.athleteId}>
                <AthleteRow
                  athlete={athlete}
                  href={athleteHref(athlete.slug, here)}
                  level={filters.level}
                  season={season}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {page.more && filters.page < MAX_ATHLETES_PAGE && (
        <div className="px-4">
          <Link
            href={athleteListHref({ ...filters, page: filters.page + 1 })}
            scroll={false}
            className={secondary}
          >
            {text.more(Math.min(ATHLETES_PAGE_SIZE, page.total - page.items.length))}
          </Link>
        </div>
      )}
    </>
  );
}
