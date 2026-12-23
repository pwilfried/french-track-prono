import type { AthleteDirectory, GameSeason } from "@/application/browse-athletes";
import type { AthleteListItem, LevelParticipation } from "@/domain/athlete-list";
import { GAMES_BEFORE_CURRENT_SEASON } from "@/domain/manager-price";

export type DirectoryAthlete = Omit<AthleteListItem, "races" | "scheduled">;

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Test double of the AthleteDirectory port: the athletes, their participation by season and level
 * (`athleteId` on each row) and the season, filtered and sorted as the database does.
 */
export function createInMemoryAthleteDirectory(
  athletes: DirectoryAthlete[],
  participation: (LevelParticipation & { athleteId: string })[] = [],
  season: GameSeason = { currentSeason: 2027, gamesPlayed: 0 },
): AthleteDirectory {
  const reference =
    season.gamesPlayed >= GAMES_BEFORE_CURRENT_SEASON
      ? season.currentSeason
      : season.currentSeason - 1;
  return {
    async list(query) {
      const q = plain(query.query.trim());
      const rows = athletes.map((a): AthleteListItem => {
        const mine = participation.filter(
          (p) =>
            p.athleteId === a.athleteId &&
            p.season === reference &&
            (query.level === null || p.level === query.level),
        );
        return {
          ...a,
          races: mine.reduce((n, p) => n + Math.max(0, p.races), 0),
          scheduled: mine.reduce((n, p) => n + p.scheduled, 0),
        };
      });
      const rate = (a: AthleteListItem) =>
        a.scheduled > 0 ? Math.min(1, a.races / a.scheduled) : -1;
      const found = rows
        .filter(
          (a) =>
            (!q || plain(a.name).includes(q)) &&
            (query.families.length === 0 ||
              (a.family !== null && query.families.includes(a.family))) &&
            (query.sex === null || a.gender === query.sex) &&
            (query.france === null || (a.countryCode === "FRA") === query.france) &&
            (query.level === null || a.races > 0) &&
            (!query.regular || (a.scheduled > 0 && a.races * 2 >= a.scheduled)) &&
            (query.maxPrice === null || a.price <= query.maxPrice),
        )
        .sort((a, b) => {
          const byName = a.name.localeCompare(b.name);
          if (query.sort === "price") return b.price - a.price || byName;
          if (query.sort === "participation") return rate(b) - rate(a) || byName;
          if (query.sort === "pb" || query.sort === "sb") {
            // Marks read as numbers, lower first: enough for the fakes of the tests (times).
            const mark = (x: AthleteListItem) => x[query.sort as "pb" | "sb"];
            return (
              Number(mark(a) === null) - Number(mark(b) === null) ||
              (a.discipline ?? "").localeCompare(b.discipline ?? "") ||
              Number.parseFloat(mark(a) ?? "0") - Number.parseFloat(mark(b) ?? "0") ||
              byName
            );
          }
          return byName;
        });
      return {
        items: found.slice(query.offset, query.offset + query.limit),
        total: found.length,
      };
    },
    async participation(athleteId) {
      return participation
        .filter(
          (p) =>
            p.athleteId === athleteId &&
            p.season >= season.currentSeason - 3 &&
            p.season <= season.currentSeason,
        )
        .map(({ season, level, races, scheduled }) => ({ season, level, races, scheduled }));
    },
    async gameSeason() {
      return season;
    },
  };
}
