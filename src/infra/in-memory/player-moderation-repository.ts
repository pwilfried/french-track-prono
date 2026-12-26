import type { PlayerSanction } from "@/application/player-file";
import type {
  AdminPlayer,
  PlayerLeague,
  PlayerModerationRepository,
} from "@/application/player-moderation";
import { matchesWords, normalizeSearch } from "@/domain/list-view";
import type { PlayerFilter } from "@/domain/player-search";
import { suspensionEnd } from "@/domain/player-suspension";

const DAY = 24 * 60 * 60 * 1000;
/** As in the database: searches by e-mail an admin may make in a minute. */
const EMAIL_SEARCHES = 10;

const within = (iso: string, days: number) => Date.now() - Date.parse(iso) <= days * DAY;
const FILTER: Record<PlayerFilter, (player: AdminPlayer) => boolean> = {
  all: () => true,
  reported: (p) => p.reports > 0,
  blocked: (p) => p.suspended,
  fresh: (p) => within(p.joinedAt, 7),
  idle: (p) => !within(p.lastActiveAt, 30),
  no_prediction: (p) => p.predictions === 0,
};

type NewPlayer = Pick<AdminPlayer, "id" | "pseudo" | "bib" | "isAdmin" | "joinedAt"> &
  Partial<AdminPlayer>;

/** Test double of the PlayerModerationRepository port: one store, a session per admin or not. */
export function createInMemoryPlayerStore(players: NewPlayer[] = []) {
  const all = new Map<string, AdminPlayer>();
  const leagues = new Map<string, PlayerLeague[]>();
  const emails = new Map<string, string>();
  const sessions = new Map<string, number>();
  const sanctions = new Map<string, PlayerSanction[]>();
  /** The pseudo the team gave to a player, by player. */
  const provisional = new Map<string, string>();
  const running = (id: string) => sanctions.get(id)?.find((s) => s.running);
  const outOfRankings = (id: string) => running(id)?.endsAt === null;
  const add = (player: NewPlayer, email?: string) => {
    if (email) emails.set(email.toLowerCase(), player.id);
    sessions.set(player.id, 1);
    all.set(player.id, {
      suspended: false,
      club: null,
      points: 0,
      predictions: 0,
      leagues: 0,
      lastActiveAt: player.joinedAt,
      reports: 0,
      rank: null,
      ...player,
    });
  };
  players.forEach((player) => add(player));
  const ranked = () => {
    const inRanking = (p: AdminPlayer) => !outOfRankings(p.id) && p.points > 0;
    const players = [...all.values()];
    return players.map((player) => ({
      ...player,
      rank: inRanking(player)
        ? 1 + players.filter((p) => inRanking(p) && p.points > player.points).length
        : null,
    }));
  };
  return {
    add,
    /** A new player is signed in on one device. */
    sessionsOf: (playerId: string) => sessions.get(playerId) ?? 0,
    /** Another player reports the pseudo of this one. */
    reportPseudo(playerId: string) {
      const player = all.get(playerId);
      if (player) player.reports += 1;
    },
    /** The player is alone in a new league. */
    joinLeague(playerId: string, name: string) {
      const list = leagues.get(playerId) ?? [];
      list.push({ id: crypto.randomUUID(), name, memberCount: 1, rank: 1 });
      leagues.set(playerId, list);
      const player = all.get(playerId);
      if (player) player.leagues = list.length;
    },
    session({ isAdmin }: { isAdmin: boolean }): PlayerModerationRepository {
      const target = (id: string) => {
        const player = all.get(id);
        return player && !player.isAdmin ? player : null;
      };
      let searches = 0;
      return {
        async list({ query, filter, offset, limit }) {
          if (!isAdmin) return "not_admin";
          const found = ranked()
            .filter((p) => FILTER[filter](p) && matchesWords(p.pseudo, normalizeSearch(query)))
            .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
          return { players: found.slice(offset, offset + limit), total: found.length };
        },
        async find(id) {
          if (!isAdmin) return "not_admin";
          return ranked().find((p) => p.id === id) ?? null;
        },
        async findIdByEmail(email) {
          if (!isAdmin) return "not_admin";
          if (++searches > EMAIL_SEARCHES) return "too_many";
          return emails.get(email.toLowerCase()) ?? null;
        },
        async counts() {
          if (!isAdmin) return "not_admin";
          const players = [...all.values()];
          const count = (filter: PlayerFilter) => players.filter(FILTER[filter]).length;
          return {
            all: count("all"),
            reported: count("reported"),
            blocked: count("blocked"),
            fresh: count("fresh"),
            idle: count("idle"),
            no_prediction: count("no_prediction"),
            activeWeek: players.filter((p) => within(p.lastActiveAt, 7)).length,
            toHandle: count("reported"),
          };
        },
        async blockedIds() {
          if (!isAdmin) return "not_admin";
          return [...all.values()].filter((p) => outOfRankings(p.id)).map((p) => p.id);
        },
        async leaguesOf(id) {
          if (!isAdmin) return "not_admin";
          return (leagues.get(id) ?? []).map((l) => ({ ...l }));
        },
        async file(id) {
          if (!isAdmin) return "not_admin";
          if (!all.has(id)) return null;
          return {
            ownedLeagues: (leagues.get(id) ?? []).map((l) => l.id),
            predictions: [],
            managerTeams: [],
            trophies: [],
            reports: [],
            sanctions: (sanctions.get(id) ?? []).map((s) => ({ ...s })),
            support: {
              lastSignInAt: all.get(id)!.joinedAt,
              emailConfirmed: true,
              demo: true,
              notified: false,
              reminders: null,
            },
          };
        },
        async suspend(id, length, reason) {
          if (!isAdmin) return "not_admin";
          const player = target(id);
          if (!player) return "unknown";
          if (running(id)) return "already_suspended";
          const now = new Date();
          const sanction: PlayerSanction = {
            id: crypto.randomUUID(),
            kind: "suspension",
            reason,
            startsAt: now.toISOString(),
            endsAt: suspensionEnd(length, now)?.toISOString() ?? null,
            lifted: false,
            running: true,
          };
          sanctions.set(id, [sanction, ...(sanctions.get(id) ?? [])]);
          player.suspended = true;
          return { line: crypto.randomUUID() };
        },
        async liftSuspension(id) {
          if (!isAdmin) return "not_admin";
          const player = all.get(id);
          if (!player) return "unknown";
          const sanction = running(id);
          if (!sanction) return "not_suspended";
          Object.assign(sanction, { running: false, lifted: true });
          player.suspended = false;
          return { line: crypto.randomUUID() };
        },
        async remove(id) {
          if (!isAdmin) return "not_admin";
          if (!target(id)) return "unknown";
          all.delete(id);
          return "done";
        },
        async signOutEverywhere(id) {
          if (!isAdmin) return "not_admin";
          if (!target(id)) return "unknown";
          sessions.delete(id);
          return "done";
        },
        async replacePseudo(id, reason) {
          if (!isAdmin) return "not_admin";
          const player = target(id);
          if (!player) return "unknown";
          if (provisional.get(id) === player.pseudo) return "already_replaced";
          player.pseudo = `Joueur_${1000 + provisional.size}`;
          provisional.set(id, player.pseudo);
          player.reports = 0;
          const warning: PlayerSanction = {
            id: crypto.randomUUID(),
            kind: "warning",
            reason,
            startsAt: new Date().toISOString(),
            endsAt: null,
            lifted: false,
            running: false,
          };
          sanctions.set(id, [warning, ...(sanctions.get(id) ?? [])]);
          return { line: crypto.randomUUID() };
        },
        async dismissPseudoReports(id) {
          if (!isAdmin) return "not_admin";
          const player = all.get(id);
          if (!player) return "unknown";
          player.reports = 0;
          return "done";
        },
      };
    },
  };
}
