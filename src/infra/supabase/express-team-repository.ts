import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  ExpressPlayEvent,
  ExpressTeam,
  ExpressTeamRefusal,
  ExpressTeamRepository,
} from "@/application/manager-express-team";
import type { ExpressPerformance } from "@/domain/manager-express-score";

import { throwIfSuspended } from "./suspended-player";

/** The error codes of save_express_team (20261224070000_manager_express_teams.sql). */
const REFUSALS: Record<string, ExpressTeamRefusal> = {
  "42501": "sign_in",
  P0002: "not_found",
  "22P02": "events",
  FT095: "locked",
  FT096: "events",
  FT097: "athlete",
  FT098: "withdrawn",
  FT099: "budget",
};

type EveningRow = {
  id: string;
  budget: number;
  lock_at: string;
  competitions: { name: string; city: string | null };
  express_events: {
    event_id: string;
    position: number;
    events: { discipline: string; gender: "F" | "M" | "X"; starts_at: string; cancelled_at: string | null };
    express_prices: {
      athlete_id: string;
      price: number;
      entries: { season_best: string | null; athletes: { name: string; country_code: string } };
    }[];
  }[];
};

const iso = (at: string) => new Date(at).toISOString();

/**
 * The player's side of a Manager express evening (#2040): the published evening read from the
 * tables (by visitors too), the team written through save_express_team, which checks everything
 * again. `userId`: the signed-in player, or null for a visitor.
 */
export function createSupabaseExpressTeamRepository(
  client: SupabaseClient,
  userId: string | null,
): ExpressTeamRepository {
  /** A player's team as the policies let the session read it (express_team_visible), or null. */
  const team = async (id: string, player: string): Promise<ExpressTeam | null> => {
    const [row, picks] = await Promise.all([
      client
        .from("express_teams")
        .select("spent")
        .eq("evening_id", id)
        .eq("user_id", player)
        .returns<{ spent: number }[]>()
        .maybeSingle(),
      client
        .from("express_picks")
        .select("event_id, athlete_id")
        .eq("evening_id", id)
        .eq("user_id", player)
        .returns<{ event_id: string; athlete_id: string }[]>(),
    ]);
    if (row.error?.code === "22P02" || picks.error?.code === "22P02") return null;
    if (row.error || picks.error) throw new UseCaseError("EXPRESS_UNAVAILABLE");
    if (!row.data) return null;
    return {
      spent: row.data.spent,
      picks: picks.data.map((p) => ({ eventId: p.event_id, athleteId: p.athlete_id })),
    };
  };
  return {
    async evening(id) {
      const { data, error } = await client
        .from("express_evenings")
        .select(
          `id, budget, lock_at, competitions!inner(name, city),
           express_events(event_id, position, events!inner(discipline, gender, starts_at, cancelled_at),
             express_prices(athlete_id, price,
               entries!inner(season_best, athletes!inner(name, country_code))))`,
        )
        .eq("id", id)
        .not("published_at", "is", null)
        .returns<EveningRow[]>()
        .maybeSingle();
      if (error) {
        // Not a uuid: no such evening.
        if (error.code === "22P02") return null;
        throw new UseCaseError("EXPRESS_UNAVAILABLE");
      }
      if (!data) return null;
      const eventIds = data.express_events.map((e) => e.event_id);
      // The results of the evening's events (public): the withdrawals (DNS) and the places.
      const performances = await client
        .from("event_performances")
        .select("event_id, athlete_id, status, place")
        .in("event_id", eventIds)
        .returns<
          {
            event_id: string;
            athlete_id: string;
            status: ExpressPerformance["status"];
            place: number | null;
          }[]
        >();
      if (performances.error) throw new UseCaseError("EXPRESS_UNAVAILABLE");
      const results = new Map(
        performances.data.map((r) => [
          `${r.event_id}/${r.athlete_id}`,
          { status: r.status, place: r.place },
        ]),
      );
      const events: ExpressPlayEvent[] = [...data.express_events]
        .sort((a, b) => a.position - b.position)
        .map((e) => ({
          eventId: e.event_id,
          discipline: e.events.discipline,
          gender: e.events.gender,
          startsAt: iso(e.events.starts_at),
          cancelled: e.events.cancelled_at !== null,
          athletes: e.express_prices
            .map((p) => ({
              athleteId: p.athlete_id,
              name: p.entries.athletes.name,
              countryCode: p.entries.athletes.country_code,
              seasonBest: p.entries.season_best || null,
              price: p.price,
              withdrawn: results.get(`${e.event_id}/${p.athlete_id}`)?.status === "dns",
              result: results.get(`${e.event_id}/${p.athlete_id}`) ?? null,
            }))
            .sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, "fr")),
        }));
      return {
        id: data.id,
        competitionName: data.competitions.name,
        city: data.competitions.city,
        budget: data.budget,
        lockAt: iso(data.lock_at),
        events,
      };
    },

    async openEvening() {
      const { data, error } = await client
        .from("express_evenings")
        .select("id, budget, event_count, lock_at")
        .not("published_at", "is", null)
        .gt("lock_at", new Date().toISOString())
        .order("lock_at", { ascending: true })
        .limit(1)
        .returns<{ id: string; budget: number; event_count: number; lock_at: string }[]>();
      if (error) throw new UseCaseError("EXPRESS_UNAVAILABLE");
      const open = data[0];
      return open
        ? { id: open.id, budget: open.budget, events: open.event_count, lockAt: iso(open.lock_at) }
        : null;
    },

    async myTeam(id) {
      return userId ? team(id, userId) : null;
    },

    async teamOf(id, player) {
      return userId ? team(id, player) : null;
    },

    async save(id, picks) {
      const { data, error } = await client.rpc("save_express_team", {
        p_evening: id,
        p_picks: picks.map((p) => ({ event_id: p.eventId, athlete_id: p.athleteId })),
      });
      if (!error) return { spent: data as number };
      throwIfSuspended(error);
      const refusal = REFUSALS[error.code];
      if (refusal) return refusal;
      throw new UseCaseError("EXPRESS_UNAVAILABLE");
    },

    async ranking(id, leagues) {
      if (!userId) return null;
      const { data, error } = await client.rpc("express_ranking", {
        p_evening: id,
        p_leagues: leagues,
      });
      if (error) {
        if (error.code === "P0002" || error.code === "22P02") return [];
        throw new UseCaseError("EXPRESS_UNAVAILABLE");
      }
      type Row = { user_id: string; pseudo: string; points: number; spent: number };
      return ((data ?? []) as Row[]).map((r) => ({
        userId: r.user_id,
        pseudo: r.pseudo,
        points: r.points,
        spent: r.spent,
      }));
    },

    async hasLeague() {
      if (!userId) return false;
      const { count, error } = await client
        .from("league_members")
        .select("league_id", { count: "exact", head: true })
        .eq("user_id", userId);
      if (error) throw new UseCaseError("EXPRESS_UNAVAILABLE");
      return (count ?? 0) > 0;
    },
  };
}
