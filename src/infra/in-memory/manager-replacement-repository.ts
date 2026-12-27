import type {
  ManagerReplacementRepository,
  ReplacementNumbers,
  Takeover,
} from "@/application/manager-replacement";
import type { Outfit } from "@/domain/outfit";

type Player = {
  userId: string;
  pseudo: string;
  outfit: Outfit;
  blocked?: boolean;
  admin?: boolean;
};
type League = {
  id: string;
  name: string;
  ownerId: string;
  mercatoOpen: boolean;
  seasonOver: boolean;
  members: string[];
  /** The participants who still play (a lineup validated, a bid): the creator keeps off. */
  active: Set<string>;
  /** What the team of each place holds, by participant. */
  teams: Map<string, Omit<ReplacementNumbers, "members">>;
};
type Invitation = {
  id: string;
  leagueId: string;
  leavingId: string;
  inviteeId: string;
  invitedBy: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "refused";
  /** Set when the creator invited (#2263): the player may refuse until then. */
  noticeUntil: number | null;
  expiresAt: number;
  answeredAt: string | null;
};

const HOURS_48 = 48 * 3600 * 1000;
/** The notice of a player the creator wants replaced (private.manager_replacement_notice). */
const NOTICE = HOURS_48;
const SEARCHES_AN_HOUR = 30;

/**
 * Test double of the ManagerReplacementRepository port: one store, a session per player, with the
 * rights of the database (the player who goes, the creator for an inactive player after a notice,
 * or the admin; only the invitee answers).
 */
export function createInMemoryManagerReplacementStore(players: Player[], now = () => Date.now()) {
  const leagues: League[] = [];
  const invitations: Invitation[] = [];
  const searches = new Map<string, number[]>();
  let next = 0;

  const player = (id: string) => players.find((p) => p.userId === id);
  const byPseudo = (pseudo: string) =>
    players.find((p) => p.pseudo.toLowerCase() === pseudo.trim().toLowerCase() && !p.blocked);
  const pending = (i: Invitation) => i.status === "pending" && i.expiresAt > now();
  /**
   * A refusal protects the player until the next matchday locks (#2286); no matchday is played
   * here, so it lasts.
   */
  const refused = (league: League, leavingId: string) =>
    invitations.some(
      (i) => i.leagueId === league.id && i.leavingId === leavingId && i.status === "refused",
    );
  const mayReplace = (me: string, league: League | undefined, leavingId: string) =>
    !!league &&
    league.members.includes(leavingId) &&
    (me === leavingId ||
      !!player(me)?.admin ||
      (league.ownerId === me && !league.active.has(leavingId) && !refused(league, leavingId)));
  const numbers = (league: League, userId: string): ReplacementNumbers => ({
    ...(league.teams.get(userId) ?? {
      rank: league.members.indexOf(userId) + 1,
      points: 0,
      athletes: 0,
      roundsLeft: 0,
      roundsTotal: 0,
    }),
    members: league.members.length,
  });
  const iso = (time: number | null) => (time === null ? null : new Date(time).toISOString());
  const face = (id: string) => {
    const p = player(id)!;
    return { pseudo: p.pseudo, outfit: p.outfit };
  };

  return {
    addLeague(league: Omit<League, "teams" | "seasonOver" | "active"> & { seasonOver?: boolean }) {
      leagues.push({ seasonOver: false, ...league, active: new Set(), teams: new Map() });
    },
    /** The participant validates a lineup (refusing the creator's invitation) or bids. */
    activate(leagueId: string, userId: string) {
      leagues.find((l) => l.id === leagueId)!.active.add(userId);
      for (const i of invitations)
        if (i.leagueId === leagueId && i.leavingId === userId && i.noticeUntil && pending(i))
          i.status = "refused";
    },
    /** Time has passed: the notice of every pending invitation is over. */
    endNotices() {
      for (const i of invitations) if (i.noticeUntil) i.noticeUntil = now() - 1;
    },
    setTeam(leagueId: string, userId: string, team: Omit<ReplacementNumbers, "members">) {
      leagues.find((l) => l.id === leagueId)!.teams.set(userId, team);
    },
    league(id: string) {
      return leagues.find((l) => l.id === id);
    },
    session(me: string): ManagerReplacementRepository {
      return {
        async search(leagueId, leavingId, query) {
          const league = leagues.find((l) => l.id === leagueId);
          if (!mayReplace(me, league, leavingId)) return "not_allowed";
          const q = query.trim().toLowerCase();
          if (q.length < 3 || q.length > 24) return [];
          const hour = now() - 3600 * 1000;
          const mine = (searches.get(me) ?? []).filter((at) => at > hour);
          if (mine.length >= SEARCHES_AN_HOUR) return "too_many";
          searches.set(me, [...mine, now()]);
          return players
            .filter(
              (p) => !p.blocked && p.userId !== leavingId && p.pseudo.toLowerCase().startsWith(q),
            )
            .sort((a, b) => a.pseudo.toLowerCase().localeCompare(b.pseudo.toLowerCase()))
            .slice(0, 5)
            .map((p) => ({
              pseudo: p.pseudo,
              outfit: p.outfit,
              member: league!.members.includes(p.userId),
            }));
        },
        async place(leagueId, leavingId) {
          const league = leagues.find((l) => l.id === leagueId);
          if (!league || !mayReplace(me, league, leavingId)) return "not_allowed";
          const open = invitations.find(
            (i) => i.leagueId === leagueId && i.leavingId === leavingId && pending(i),
          );
          return {
            leagueName: league.name,
            leaving: face(leavingId),
            leavingIsOwner: league.ownerId === leavingId,
            mercatoOpen: league.mercatoOpen,
            numbers: numbers(league, leavingId),
            pending: open
              ? {
                  id: open.id,
                  invitee: face(open.inviteeId),
                  expiresAt: new Date(open.expiresAt).toISOString(),
                  takesOverAt: iso(open.noticeUntil),
                }
              : null,
          };
        },
        async invite(leagueId, leavingId, pseudo) {
          const league = leagues.find((l) => l.id === leagueId);
          const admin = !!player(me)?.admin;
          if (
            league?.ownerId === me &&
            me !== leavingId &&
            !admin &&
            league.members.includes(leavingId)
          ) {
            if (league.active.has(leavingId)) return "active";
            if (refused(league, leavingId)) return "refused";
          }
          if (!league || !mayReplace(me, league, leavingId)) return "not_allowed";
          if (!league.mercatoOpen) return "mercato_not_open";
          if (league.seasonOver) return "season_over";
          const invitee = byPseudo(pseudo);
          if (!invitee) return "unknown_player";
          if (league.members.includes(invitee.userId)) return "member";
          if (
            invitations.some(
              (i) => i.leagueId === leagueId && i.leavingId === leavingId && pending(i),
            )
          )
            return "pending";
          const noticeUntil = me === leavingId || admin ? null : now() + NOTICE;
          invitations.push({
            id: `invitation-${++next}`,
            leagueId,
            leavingId,
            inviteeId: invitee.userId,
            invitedBy: me,
            status: "pending",
            noticeUntil,
            expiresAt: (noticeUntil ?? now()) + HOURS_48,
            answeredAt: null,
          });
          return "invited";
        },
        async cancel(invitationId) {
          const invitation = invitations.find((i) => i.id === invitationId);
          if (!invitation || invitation.status !== "pending") return "cancelled";
          const league = leagues.find((l) => l.id === invitation.leagueId);
          if (
            me !== invitation.leavingId &&
            me !== invitation.invitedBy &&
            league?.ownerId !== me &&
            !player(me)?.admin
          )
            return "not_allowed";
          invitation.status =
            me === invitation.leavingId && invitation.noticeUntil ? "refused" : "cancelled";
          return "cancelled";
        },
        async received() {
          return invitations
            .filter((i) => i.inviteeId === me && pending(i))
            .sort((a, b) => a.expiresAt - b.expiresAt)
            .map((i) => {
              const league = leagues.find((l) => l.id === i.leagueId)!;
              return {
                id: i.id,
                leagueId: league.id,
                leagueName: league.name,
                leaving: face(i.leavingId),
                leavingIsOwner: league.ownerId === i.leavingId,
                numbers: numbers(league, i.leavingId),
                expiresAt: new Date(i.expiresAt).toISOString(),
                takesOverAt: iso(i.noticeUntil),
              };
            });
        },
        async notices() {
          return invitations
            .filter((i) => i.leavingId === me && i.noticeUntil !== null && pending(i))
            .sort((a, b) => a.noticeUntil! - b.noticeUntil!)
            .map((i) => ({
              id: i.id,
              leagueId: i.leagueId,
              leagueName: leagues.find((l) => l.id === i.leagueId)!.name,
              invitee: face(i.inviteeId),
              noticeUntil: new Date(i.noticeUntil!).toISOString(),
            }));
        },
        async replaceable(leagueId) {
          const league = leagues.find((l) => l.id === leagueId);
          return league ? league.members.filter((id) => mayReplace(me, league, id)) : [];
        },
        async answer(invitationId, accept) {
          const invitation = invitations.find((i) => i.id === invitationId);
          if (!invitation || invitation.inviteeId !== me) return "not_allowed";
          const league = leagues.find((l) => l.id === invitation.leagueId)!;
          if (!pending(invitation) || !league.members.includes(invitation.leavingId))
            return "expired";
          if (!accept) {
            invitation.status = "declined";
            return { leagueId: league.id };
          }
          if (invitation.noticeUntil !== null) {
            if (invitation.noticeUntil > now()) return "notice";
            if (league.active.has(invitation.leavingId)) return "expired";
          }
          if (league.members.includes(me)) return "member";
          if (league.seasonOver) return "season_over";
          league.members[league.members.indexOf(invitation.leavingId)] = me;
          const team = league.teams.get(invitation.leavingId);
          league.teams.delete(invitation.leavingId);
          if (team) league.teams.set(me, team);
          if (league.ownerId === invitation.leavingId) league.ownerId = me;
          invitation.status = "accepted";
          invitation.answeredAt = new Date(now()).toISOString();
          return { leagueId: league.id };
        },
        async takeovers(leagueId) {
          const league = leagues.find((l) => l.id === leagueId);
          if (!league || !league.members.includes(me)) return [];
          const latest = new Map<string, Takeover>();
          for (const i of invitations) {
            if (i.leagueId !== leagueId || i.status !== "accepted") continue;
            if (!league.members.includes(i.inviteeId)) continue;
            latest.set(i.inviteeId, {
              userId: i.inviteeId,
              fromPseudo: player(i.leavingId)?.pseudo ?? null,
              at: i.answeredAt!,
            });
          }
          return [...latest.values()];
        },
      };
    },
  };
}
