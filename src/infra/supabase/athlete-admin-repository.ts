import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  AthleteAdminRepository,
  AthleteMergeConflict,
  AthleteQuality,
  AthleteSummary,
  AthleteUse,
  RecordGap,
  RecordSource,
  WikidataStatus,
} from "@/application/edit-athlete";
import { UseCaseError } from "@/application/errors";
import type { WorldAthleticsStatus } from "@/application/world-athletics-update";
import type { RecordKind } from "@/domain/athlete";
import type { EventGender } from "@/domain/event";
import type { AthleteCondition } from "@/domain/manager-price";

import { variantsOf } from "./athlete-variants";
import { readAll } from "./read-all";

type AthleteRow = { id: string; slug: string; name: string; country_code: string; gender: EventGender };

type GapRow = {
  athlete_id: string;
  discipline: string;
  kind: "pr" | "sb";
  source: RecordGap["source"];
  mark: string;
  record_date: string | null;
  meeting_name: string | null;
  read_at: string;
  settled: RecordGap["settled"];
};

const GAP_COLUMNS =
  "athlete_id, discipline, kind, source, mark, record_date, meeting_name, read_at, settled";

const gap = (row: GapRow): RecordGap => ({
  discipline: row.discipline,
  kind: row.kind,
  source: row.source,
  mark: row.mark,
  date: row.record_date,
  meeting: row.meeting_name,
  readAt: row.read_at,
  settled: row.settled,
});

const summary = (row: AthleteRow): AthleteSummary => ({
  athleteId: row.id,
  slug: row.slug,
  name: row.name,
  countryCode: row.country_code,
  gender: row.gender,
});

const listItem = (
  row: AthleteRow & {
    manager_price: number | null;
    athlete_disciplines: { discipline: string; is_primary: boolean }[];
  },
) => ({
  ...summary(row),
  disciplines: row.athlete_disciplines.map((d) => d.discipline),
  mainDiscipline: row.athlete_disciplines.find((d) => d.is_primary)?.discipline ?? null,
  managerPrice: row.manager_price,
});

/** The client must carry the admin's session: the functions refuse anyone else. */
export function createSupabaseAthleteAdminRepository(client: SupabaseClient): AthleteAdminRepository {
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await client.rpc(fn, args);
    if (!error) return "saved" as const;
    if (error.code === "42501") return "not_admin" as const;
    throw new UseCaseError("ATHLETES_UNAVAILABLE");
  };
  /** Every row of a function that returns athlete ids. */
  const athleteIds = async (fn: string) => {
    const { data, error } = await readAll<{ athlete_id: string }>((from, to) =>
      client.rpc(fn).range(from, to),
    );
    if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
    return data.map((r) => r.athlete_id);
  };
  return {
    async list() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("athletes")
          .select(
            "id, slug, name, country_code, gender, kind, manager_price, athlete_disciplines(discipline, is_primary), athlete_name_variants(name)",
          )
          .order("id")
          .range(from, to)
          .returns<
            (AthleteRow & {
              kind: "athlete" | "team";
              manager_price: number | null;
              athlete_disciplines: { discipline: string; is_primary: boolean }[];
              athlete_name_variants: { name: string }[];
            })[]
          >(),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data.map((row) => ({
        ...listItem(row),
        ...variantsOf(row),
        team: row.kind === "team",
      }));
    },

    async search(input) {
      const { data: found, error } = await client
        .rpc("search_athletes", {
          p_query: input.query,
          p_discipline: input.discipline ?? null,
          p_gender: input.gender ?? null,
          p_country: input.country?.trim() || null,
          p_limit: input.limit,
        })
        .select("athlete_id, total");
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const hits = (found ?? []) as unknown as { athlete_id: string; total: number }[];
      if (hits.length === 0) return { items: [], total: 0 };
      const { data, error: readError } = await client
        .from("athletes")
        .select(
          "id, slug, name, country_code, gender, manager_price, athlete_disciplines(discipline, is_primary)",
        )
        .in(
          "id",
          hits.map((h) => h.athlete_id),
        )
        .returns<
          (AthleteRow & {
            manager_price: number | null;
            athlete_disciplines: { discipline: string; is_primary: boolean }[];
          })[]
        >();
      if (readError) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const rows = new Map(data.map((row) => [row.id, row]));
      return {
        // The database ranked them: keep its order.
        items: hits.flatMap((h) => {
          const row = rows.get(h.athlete_id);
          return row ? [listItem(row)] : [];
        }),
        total: Number(hits[0]!.total),
      };
    },

    async qualityCounts() {
      const { data, error } = await client.rpc("admin_athlete_quality_counts");
      const row = (data as Record<string, number>[] | null)?.[0];
      if (error?.code === "42501") throw new UseCaseError("NOT_ADMIN");
      if (error || !row) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return {
        to_link: row.to_link!,
        duplicates: row.duplicates!,
        no_discipline: row.no_discipline!,
        no_price: row.no_price!,
        no_record: row.no_record!,
      } satisfies Record<AthleteQuality, number>;
    },

    async searchByQuality(kind, limit) {
      const { data: found, error } = await client
        .rpc("admin_athletes_by_quality", { p_kind: kind, p_limit: limit })
        .select("athlete_id, total");
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const hits = (found ?? []) as unknown as { athlete_id: string; total: number }[];
      if (hits.length === 0) return { items: [], total: 0 };
      const { data, error: readError } = await client
        .from("athletes")
        .select(
          "id, slug, name, country_code, gender, manager_price, athlete_disciplines(discipline, is_primary)",
        )
        .in(
          "id",
          hits.map((h) => h.athlete_id),
        )
        .returns<
          (AthleteRow & {
            manager_price: number | null;
            athlete_disciplines: { discipline: string; is_primary: boolean }[];
          })[]
        >();
      if (readError) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const rows = new Map(data.map((row) => [row.id, row]));
      return {
        items: hits.flatMap((h) => {
          const row = rows.get(h.athlete_id);
          return row ? [listItem(row)] : [];
        }),
        total: Number(hits[0]!.total),
      };
    },

    async nextDuplicate() {
      const { data, error } = await client.rpc("admin_next_athlete_duplicate");
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const r = (data as Record<string, string | number | boolean | null>[] | null)?.[0];
      if (!r) return null;
      const side = (p: "a" | "b") => ({
        athleteId: r[`${p}_id`] as string,
        slug: r[`${p}_slug`] as string,
        name: r[`${p}_name`] as string,
        countryCode: (r[`${p}_country`] as string).trim(),
        discipline: (r[`${p}_discipline`] as string | null) ?? null,
        fromWikidata: r[`${p}_wikidata`] as boolean,
        entries: r[`${p}_entries`] as number,
        predictions: r[`${p}_predictions`] as number,
      });
      return {
        remaining: r.total as number,
        sameSpelling: r.same_spelling as boolean,
        a: side("a"),
        b: side("b"),
      };
    },

    markNotDuplicate: (aId, bId, undo = false) =>
      call(undo ? "admin_unmark_not_duplicate" : "admin_mark_not_duplicate", {
        p_a: aId,
        p_b: bId,
      }),

    async disciplineEvidence(limit) {
      const { data, error } = await client.rpc("admin_discipline_evidence", { p_limit: limit });
      if (error?.code === "42501") throw new UseCaseError("NOT_ADMIN");
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return ((data ?? []) as { athlete_id: string; event: string; races: number }[]).map((r) => ({
        athleteId: r.athlete_id,
        event: r.event,
        races: r.races,
      }));
    },

    async applyDeducedDisciplines(proposals) {
      const { data, error } = await client.rpc("admin_apply_deduced_disciplines", {
        p_items: proposals.map((p) => ({
          athlete_id: p.athleteId,
          discipline: p.discipline,
          is_primary: p.isPrimary,
        })),
      });
      if (error?.code === "42501") return "not_admin" as const;
      if (error?.code === "55P03") return "busy" as const;
      if (error?.code === "54000") return "too_many" as const;
      const row = (data as { batch: string | null; applied: number }[] | null)?.[0];
      if (error || !row) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return { batch: row.batch, applied: row.applied };
    },

    async undoDeducedDisciplines(batch) {
      const { data, error } = await client.rpc("admin_undo_deduced_disciplines", { p_batch: batch });
      if (error?.code === "42501") return "not_admin" as const;
      if (error?.code === "55P03") return "busy" as const;
      if (error || typeof data !== "number") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data;
    },

    async linkSafeWikidata(links) {
      const { data, error } = await client.rpc("admin_link_safe_wikidata", {
        p_items: links.map((l) => ({ athlete_id: l.athleteId, wikidata_id: l.wikidataId })),
      });
      if (error?.code === "42501") return "not_admin" as const;
      if (error?.code === "55P03") return "busy" as const;
      if (error?.code === "54000") return "too_many" as const;
      const row = (data as { batch: string | null; applied: number }[] | null)?.[0];
      if (error || !row) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return { batch: row.batch, applied: row.applied };
    },

    async undoSafeWikidata(batch) {
      const { data, error } = await client.rpc("admin_undo_safe_wikidata_links", { p_batch: batch });
      if (error?.code === "42501") return "not_admin" as const;
      if (error?.code === "55P03") return "busy" as const;
      if (error || typeof data !== "number") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data;
    },

    async countries() {
      const { data, error } = await client.rpc("athlete_countries").select("country_code");
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return ((data ?? []) as unknown as { country_code: string }[]).map((row) => row.country_code.trim()).sort();
    },

    async find(slug) {
      const { data, error } = await client
        .from("admin_athletes")
        .select(
          "id, slug, name, country_code, gender, manager_price, manager_condition, wikidata_id, wikidata_status, world_athletics_id, world_athletics_status, athlete_disciplines(discipline, is_primary), athlete_records(discipline, kind, mark, record_date, meeting_name, source, verified), athlete_name_variants(name)",
        )
        .eq("slug", slug)
        .order("name", { referencedTable: "athlete_name_variants" })
        // The admin types outdoor records (indoor ones: #1968).
        .eq("athlete_records.surface", "outdoor")
        .maybeSingle<
          AthleteRow & {
            manager_price: number | null;
            manager_condition: AthleteCondition;
            wikidata_id: string | null;
            wikidata_status: WikidataStatus;
            world_athletics_id: string | null;
            world_athletics_status: WorldAthleticsStatus;
            athlete_disciplines: { discipline: string; is_primary: boolean }[];
            athlete_records: {
              discipline: string;
              kind: RecordKind;
              mark: string;
              record_date: string | null;
              meeting_name: string | null;
              source: RecordSource | null;
              verified: boolean;
            }[];
            athlete_name_variants: { name: string }[];
          }
        >();
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      if (!data) return null;
      return {
        ...summary(data),
        disciplines: data.athlete_disciplines.map((d) => ({
          discipline: d.discipline,
          isPrimary: d.is_primary,
        })),
        records: data.athlete_records.map((r) => ({
          discipline: r.discipline,
          kind: r.kind,
          mark: r.mark,
          date: r.record_date,
          meeting: r.meeting_name,
          source: r.source,
          verified: r.verified,
        })),
        managerPrice: data.manager_price,
        condition: data.manager_condition,
        wikidataStatus: data.wikidata_status,
        wikidataId: data.wikidata_id,
        worldAthleticsStatus: data.world_athletics_status,
        worldAthleticsId: data.world_athletics_id,
        ...variantsOf(data),
        // Only for an athlete with no discipline yet: the ones Wikidata gave a PB in.
        suggestedDisciplines:
          data.athlete_disciplines.length > 0
            ? []
            : [
                ...new Set(
                  data.athlete_records.filter((r) => r.source === "wikidata").map((r) => r.discipline),
                ),
              ].sort(),
      };
    },

    async pricingFiles() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("admin_athletes")
          .select(
            "id, slug, name, country_code, gender, manager_price, manager_condition, athlete_disciplines(discipline, is_primary), athlete_records(discipline, kind, mark, record_date)",
          )
          // As `find`: the price reads the outdoor marks (#1968).
          .eq("athlete_records.surface", "outdoor")
          .in("athlete_records.kind", ["pr", "sb"])
          .order("id")
          .range(from, to)
          .returns<
            (AthleteRow & {
              manager_price: number | null;
              manager_condition: AthleteCondition;
              athlete_disciplines: { discipline: string; is_primary: boolean }[];
              athlete_records: {
                discipline: string;
                kind: RecordKind;
                mark: string;
                record_date: string | null;
              }[];
            })[]
          >(),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data.map((row) => ({
        ...summary(row),
        managerPrice: row.manager_price,
        condition: row.manager_condition,
        disciplines: row.athlete_disciplines.map((d) => ({
          discipline: d.discipline,
          isPrimary: d.is_primary,
        })),
        records: row.athlete_records.map((r) => ({
          discipline: r.discipline,
          kind: r.kind,
          mark: r.mark,
          date: r.record_date,
        })),
      }));
    },

    async listToReview() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("admin_athletes")
          .select(
            "id, slug, name, country_code, gender, athlete_wikidata_candidates(wikidata_id, label, description, birth_date, country_code)",
          )
          .eq("wikidata_status", "to_review")
          .order("id")
          .range(from, to)
          .returns<
            (AthleteRow & {
              athlete_wikidata_candidates: {
                wikidata_id: string;
                label: string;
                description: string | null;
                birth_date: string | null;
                country_code: string | null;
              }[];
            })[]
          >(),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data.map((row) => ({
        ...summary(row),
        candidates: row.athlete_wikidata_candidates.map((c) => ({
          wikidataId: c.wikidata_id,
          label: c.label,
          description: c.description,
          birthDate: c.birth_date,
          countryCode: c.country_code?.trim() || null,
        })),
      }));
    },
    async recordGaps(athleteId) {
      const { data, error } = await client
        .from("athlete_record_gaps")
        .select(GAP_COLUMNS)
        .eq("athlete_id", athleteId)
        .eq("surface", "outdoor")
        .returns<GapRow[]>();
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return (data ?? []).map(gap);
    },
    async openRecordGaps() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("athlete_record_gaps")
          .select(GAP_COLUMNS)
          .is("settled", null)
          // A gap is settled on an outdoor record (admin_settle_record_gap).
          .eq("surface", "outdoor")
          .order("athlete_id")
          .order("discipline")
          .order("kind")
          .range(from, to)
          .returns<GapRow[]>(),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      if (data.length === 0) return [];
      const ids = [...new Set(data.map((row) => row.athlete_id))];
      const athletes = await client
        .from("athletes")
        .select("id, slug, name, country_code, gender")
        .in("id", ids)
        .returns<AthleteRow[]>();
      if (athletes.error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const byId = new Map((athletes.data ?? []).map((row) => [row.id, summary(row)]));
      return data.flatMap((row) => {
        const athlete = byId.get(row.athlete_id);
        return athlete ? [{ ...gap(row), ...athlete }] : [];
      });
    },
    async settleRecordGap(athleteId, which, choice) {
      const { data, error } = await client.rpc("admin_settle_record_gap", {
        p_athlete: athleteId,
        p_discipline: which.discipline,
        p_kind: which.kind,
        p_choice: choice,
      });
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data === true ? "saved" : "unknown";
    },
    async listWorldAthleticsToReview() {
      const { data, error } = await readAll((from, to) =>
        client
          .from("admin_athletes")
          .select(
            "id, slug, name, country_code, gender, athlete_world_athletics_candidates(world_athletics_id, name, country_code)",
          )
          .eq("world_athletics_status", "to_review")
          .order("id")
          .range(from, to)
          .returns<
            (AthleteRow & {
              athlete_world_athletics_candidates: {
                world_athletics_id: string;
                name: string;
                country_code: string | null;
              }[];
            })[]
          >(),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data.map((row) => ({
        ...summary(row),
        candidates: row.athlete_world_athletics_candidates.map((c) => ({
          worldAthleticsId: c.world_athletics_id,
          name: c.name,
          countryCode: c.country_code?.trim() ?? "",
        })),
      }));
    },
    async linkWorldAthletics(athleteId, worldAthleticsId) {
      const { error } = await client.rpc("admin_link_athlete_world_athletics", {
        p_athlete: athleteId,
        p_world_athletics_id: worldAthleticsId,
      });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "23505") return "taken";
      throw new UseCaseError("ATHLETES_UNAVAILABLE");
    },
    unlinkWorldAthletics: (athleteId) =>
      call("admin_unlink_athlete_world_athletics", { p_athlete: athleteId }),
    markAbsentFromWorldAthletics: (athleteId) =>
      call("admin_mark_athlete_absent_from_world_athletics", { p_athlete: athleteId }),
    async linkWikidata(athleteId, wikidataId) {
      const { error } = await client.rpc("admin_link_athlete_wikidata", {
        p_athlete: athleteId,
        p_wikidata_id: wikidataId,
      });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "23505") return "taken";
      throw new UseCaseError("ATHLETES_UNAVAILABLE");
    },
    unlinkWikidata: (athleteId) => call("admin_unlink_athlete_wikidata", { p_athlete: athleteId }),
    markAbsentFromWikidata: (athleteId) =>
      call("admin_mark_athlete_absent_from_wikidata", { p_athlete: athleteId }),

    removeVariant: (athleteId, name) =>
      call("admin_remove_athlete_name_variant", { p_athlete: athleteId, p_name: name }),

    setPrice: (athleteId, price) =>
      call("admin_set_athlete_price", { p_athlete: athleteId, p_price: price }),
    async participation(athleteId) {
      // Everyone comes as one value: by rows, each page of 1,000 would compute it all again (#2653).
      const { data, error } = await (athleteId === null
        ? client.rpc("admin_every_athlete_participation")
        : client.rpc("admin_athlete_participation", { p_athlete: athleteId }));
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const rows = data as { athlete_id: string; season: number; races: number; scheduled: number }[];
      return rows.map((r) => ({
        athleteId: r.athlete_id,
        season: r.season,
        races: r.races,
        scheduled: r.scheduled,
      }));
    },
    async pricingSeason() {
      const { data, error } = await client.rpc("admin_manager_pricing_season").single();
      if (error || !data) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const row = data as { current_season: number; games_played: number };
      return { currentSeason: row.current_season, gamesPlayed: row.games_played };
    },
    frozen: () => athleteIds("admin_frozen_manager_athletes"),
    priceEligible: () => athleteIds("admin_manager_price_eligible_athletes"),
    async applyPrices(prices) {
      const { data, error } = await client
        .rpc("admin_apply_manager_prices", {
          p_prices: prices.map((p) => ({ athlete: p.athleteId, price: p.price })),
        })
        .single();
      if (error?.code === "42501") return "not_admin";
      if (error || !data) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const row = data as { updated: number; frozen: number };
      return { updated: row.updated, frozen: row.frozen };
    },
    async applyProposedPrices(prices) {
      const { data, error } = await client.rpc("admin_apply_proposed_prices", {
        p_prices: prices.map((p) => ({ athlete: p.athleteId, price: p.price })),
      });
      if (error?.code === "42501") return "not_admin" as const;
      if (error?.code === "55P03") return "busy" as const;
      if (error?.code === "54000") return "too_many" as const;
      const row = (data as { batch: string | null; applied: number }[] | null)?.[0];
      if (error || !row) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return { batch: row.batch, applied: row.applied };
    },
    async undoProposedPrices(batch) {
      const { data, error } = await client.rpc("admin_undo_proposed_prices", { p_batch: batch });
      if (error?.code === "42501") return "not_admin" as const;
      if (error?.code === "55P03") return "busy" as const;
      if (error || typeof data !== "number") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data;
    },
    setManagerProfile: (athleteId, profile) =>
      call("admin_set_athlete_manager_profile", {
        p_athlete: athleteId,
        p_condition: profile.condition,
      }),

    async importMany(drafts) {
      const { data, error } = await client.rpc("admin_import_athletes", {
        p_athletes: drafts.map((d) => ({
          name: d.name,
          country: d.countryCode,
          gender: d.gender,
          slug: d.slug,
          disciplines: d.disciplines.map((x) => ({ discipline: x.discipline, primary: x.isPrimary })),
          records: d.records,
        })),
      });
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE", { cause: error.code });
      return data as number;
    },
    async uses(athleteId) {
      const { data, error } = await client.rpc("admin_athlete_uses", { p_athlete: athleteId });
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE", { cause: error.code });
      return (data ?? []) as AthleteUse[];
    },
    async remove(athleteId) {
      const { error } = await client.rpc("admin_delete_athlete", { p_athlete: athleteId });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      if (error.code === "23503") return "in_use";
      throw new UseCaseError("ATHLETES_UNAVAILABLE", { cause: error.code });
    },
    async mergeConflicts(fromId, intoId) {
      const { data, error } = await client.rpc("admin_athlete_merge_conflicts", {
        p_from: fromId,
        p_into: intoId,
      });
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE", { cause: error.code });
      return (
        (data ?? []) as {
          kind: "event" | "manager";
          competition: string | null;
          discipline: string | null;
          gender: EventGender | null;
          league: string | null;
        }[]
      ).map(
        (row): AthleteMergeConflict =>
          row.kind === "event"
            ? {
                kind: "event",
                competition: row.competition ?? "",
                discipline: row.discipline ?? "",
                gender: row.gender ?? "X",
              }
            : { kind: "manager", league: row.league ?? "" },
      );
    },
    async merge(fromId, intoId) {
      const { data, error } = await client.rpc("admin_merge_athlete", {
        p_from: fromId,
        p_into: intoId,
      });
      if (!error) return { slug: data as string };
      if (error.code === "42501") return "not_admin";
      if (error.code === "22023") return "same";
      if (error.code === "P0002") return "unknown";
      if (error.code === "23503") return "conflict";
      throw new UseCaseError("ATHLETES_UNAVAILABLE", { cause: error.code });
    },

    async create(fields) {
      const created = await client.rpc("create_athlete", {
        p_name: fields.name,
        p_country: fields.countryCode,
        p_gender: fields.gender,
        p_slug: fields.slug,
      });
      if (created.error?.code === "42501") return "not_admin";
      if (created.error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const athleteId = created.data as string;
      const row = await client.from("athletes").select("slug").eq("id", athleteId).single<{ slug: string }>();
      if (row.error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return { athleteId, slug: row.data.slug };
    },
    update: (athleteId, fields) =>
      call("admin_update_athlete", {
        p_athlete: athleteId,
        p_name: fields.name,
        p_country: fields.countryCode,
        p_gender: fields.gender,
      }),
    setDiscipline: (athleteId, discipline, isPrimary) =>
      call("admin_set_athlete_discipline", {
        p_athlete: athleteId,
        p_discipline: discipline,
        p_primary: isPrimary,
      }),
    removeDiscipline: (athleteId, discipline) =>
      call("admin_remove_athlete_discipline", { p_athlete: athleteId, p_discipline: discipline }),
    setRecord: (athleteId, record) =>
      call("admin_set_athlete_record", {
        p_athlete: athleteId,
        p_discipline: record.discipline,
        p_kind: record.kind,
        p_mark: record.mark ?? "",
        p_value: record.value,
        p_date: record.date,
      }),
  };
}
