import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { RankingLine, RankingRepository } from "@/application/rankings";
import { bibOf } from "@/domain/bib";
import type { DisciplineFamily } from "@/domain/discipline";
import { disciplineRulesOf } from "@/domain/discipline-rules";
import { jokerValuesOf } from "@/domain/joker-values";
import type { JokerPoints } from "@/domain/league-jokers";
import type { ScoreReason } from "@/domain/scoring";

import { scaleOf, type RuleRow } from "./scoring-rule-repository";

type Row = {
  user_id: string;
  event_id: string;
  points: number;
  detail: { reasons?: ScoreReason[]; jokers?: Partial<JokerPoints>; winnerMark?: number };
  profiles: {
    pseudo: string;
    bib_number: number;
    bib_color: string;
    club: { id: string; name: string } | null;
  };
  events: {
    starts_at: string;
    lock_at: string;
    discipline: string;
    disciplines: { family: DisciplineFamily } | null;
  };
};

/** Lines read per request: PostgREST's max_rows, so a full page means there may be more. */
const PAGE = 1000;
/** Player ids in one request: about 3,700 characters of URL. */
const IDS_PER_REQUEST = 100;
/** Past these, the lines of every player are read and filtered here (fewer requests). */
const IDS_AT_MOST = 400;

/** Score lines as a signed-in player reads them, with the players' ids; the general ranking pages are read by ranking-page-repository.ts (#1357, #1854). */
export function createSupabaseRankingRepository(client: SupabaseClient): RankingRepository {
  return {
    async competitionLines(competitionSlug, userIds) {
      // The competition id first, then its score lines by the indexed competition_id (#1413): a
      // filter on the embedded slug is not pushed into the scan, which then reads every score line
      // of every season and checks each player's block, once per competition of the season.
      // With them, the scale it is scored with: the jokers computed when a league is shown take
      // the values and the margins of the competition, not the current ones (#1311, #1320).
      const [competition, scale] = await Promise.all([
        client
          .from("competitions")
          .select("id")
          .eq("slug", competitionSlug)
          .maybeSingle<{ id: string }>(),
        client.rpc("competition_scale", { p_competition: competitionSlug }),
      ]);
      if (competition.error || scale.error) throw new UseCaseError("RANKING_UNAVAILABLE");
      if (!competition.data) return [];
      const id = competition.data.id;
      const values = scaleOf(scale.data as RuleRow[]);
      const jokerValues = jokerValuesOf(values);
      // PostgREST cuts every answer at max_rows (1 000, supabase/config.toml): past that, a league
      // or a final missed lines without a word (#1953). Read page by page, each page after the last
      // (final, player) read: scoring a final again deletes its lines and inserts them with new
      // random ids, but the same (final, player), so a line is never read twice nor skipped (#2146).
      const readAll = async (players?: readonly string[]) => {
        const rows: Row[] = [];
        for (;;) {
          let query = client
            .from("score_events")
            .select("user_id, event_id, points, detail, profiles!inner(pseudo, bib_number, bib_color, club:clubs(id, name)), events!inner(starts_at, lock_at, discipline, disciplines(family))")
            .eq("competition_id", id)
            .eq("source", "prediction");
          if (players) query = query.in("user_id", players);
          const last = rows.at(-1);
          if (last) {
            query = query.or(
              `event_id.gt.${last.event_id},and(event_id.eq.${last.event_id},user_id.gt.${last.user_id})`,
            );
          }
          const page = await query
            .order("event_id")
            .order("user_id")
            .limit(PAGE)
            .returns<Row[]>();
          if (page.error) throw new UseCaseError("RANKING_UNAVAILABLE");
          rows.push(...page.data);
          if (page.data.length < PAGE) break;
        }
        return rows;
      };
      // A league asks for its members' lines only (#1955): a few ids per request, the URL stays
      // short. A very large league reads them all, then keeps its members'.
      let data: Row[];
      if (!userIds) data = await readAll();
      else if (userIds.length > IDS_AT_MOST) {
        const kept = new Set(userIds);
        data = (await readAll()).filter((row) => kept.has(row.user_id));
      } else {
        const chunks: string[][] = [];
        for (let i = 0; i < userIds.length; i += IDS_PER_REQUEST) {
          chunks.push(userIds.slice(i, i + IDS_PER_REQUEST));
        }
        data = (await Promise.all(chunks.map(readAll))).flat();
      }
      return data.map(
        (row): RankingLine => ({
          userId: row.user_id,
          pseudo: row.profiles.pseudo,
          bib: bibOf(row.profiles.bib_number, row.profiles.bib_color),
          // Only when there is one: the line stays as the contract describes it otherwise.
          ...(row.profiles.club ? { club: row.profiles.club.name, clubId: row.profiles.club.id } : {}),
          points: row.points,
          reasons: row.detail.reasons ?? [],
          ...(row.detail.jokers ? { jokers: row.detail.jokers } : {}),
          ...(row.detail.winnerMark != null ? { winnerMark: Number(row.detail.winnerMark) } : {}),
          jokerValues,
          chronoMargin: disciplineRulesOf(values, row.events.discipline)?.chronoMargin,
          eventId: row.event_id,
          eventStartsAt: new Date(row.events.starts_at).toISOString(),
          eventLockAt: new Date(row.events.lock_at).toISOString(),
          ...(row.events.disciplines ? { eventFamily: row.events.disciplines.family } : {}),
        }),
      );
    },
  };
}
