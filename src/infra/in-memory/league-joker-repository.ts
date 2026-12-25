import type {
  CatalogueJoker,
  JokerOutcome,
  LeagueJokerPlay,
  LeagueJokerRepository,
} from "@/application/league-jokers";
import { UseCaseError } from "@/application/errors";
import { placePicks, spyLeaders, type SpyLeader } from "@/domain/consensus";
import type { JokerCut } from "@/domain/joker-cut";
import type { DisciplineFamily, MarkUnit } from "@/domain/discipline";
import {
  cocoricoAllowed,
  FRANCE,
  mirrorAllowed,
  PREDICTION_JOKERS,
  sabotageOutcomes,
  SPY_MIN_OTHERS,
  type JokerGame,
} from "@/domain/league-jokers";
import { validateJokerChoice } from "@/domain/league-joker-choice";
import { isInRange, markRange } from "@/domain/mark-range";
import type { Podium } from "@/domain/podium-draft";

/** What the fake knows: the catalogue, the leagues of the players, the events and their predictions. */
export type LeagueJokerWorld = {
  catalogue?: Record<JokerGame, CatalogueJoker[]>;
  /**
   * Each league with its members, its jokers, the events it counts and the points of its members
   * (none: 0 each), which the mirror reads (#1247).
   */
  leagues: {
    id: string;
    members: string[];
    jokers: string[];
    events: string[];
    points?: Record<string, number>;
    /** Its creator, who changes its jokers (#2043); a public league never does. */
    ownerId?: string;
    isPublic?: boolean;
    /** When it was created (absent: long ago), and when its creator last saved its cards. */
    createdAt?: string;
    jokersSeenAt?: string;
  }[];
  /**
   * The events (#1248): their discipline (absent: the 100 m), whether their competition is
   * national, the countries of their start list (absent: France) and whether the winner's mark is
   * in the results.
   */
  events: {
    id: string;
    lockAt: string;
    discipline?: { name: string; family: DisciplineFamily; unit: MarkUnit };
    national?: boolean;
    countries?: string[];
    winnerMarked?: boolean;
  }[];
  /** The events whose points exist: the sabotages there are told (#1247), a chrono given back. */
  scored?: string[];
  /** The podiums predicted on each event, by player, which the spy counts (#1493). */
  podiums?: Record<string, { userId: string; podium: Podium }[]>;
  /** The predictions added to a league, as `league:user:event`. */
  counted: string[];
  now?: () => Date;
};

const HUNDRED_METRES = { name: "100 m", family: "sprint", unit: "time" } as const;

/**
 * Test double of the LeagueJokerRepository port (#1090), with the rules of the database: once per
 * league, one per event, on a prediction added to the league (the spy too, #1121), until the
 * lock, never the spy taken back; the others see a joker once locked, a sabotage once its event
 * is scored; a sabotage aims at another member, a missed one goes back to the hand; the mirror is
 * refused to the top 3 (#1247); a chrono needs a plausible mark, and goes back to the hand once the
 * event is scored without the winner's mark; the cocorico is refused where it is greyed (#1248);
 * a joker stopped gives back the cards not locked 10 seconds after it was asked (#2378);
 * the spy reads the most picked athlete at each place, no count, nothing on a tie, never a podium
 * (#1493, #1643), taken when it is played and refused below 3 other predictions of members (#1518).
 * One store shared by every session, one session per player.
 */
export function createInMemoryLeagueJokerStore(world: LeagueJokerWorld) {
  const now = world.now ?? (() => new Date());
  const catalogue: Record<JokerGame, CatalogueJoker[]> = world.catalogue ?? {
    predictions: PREDICTION_JOKERS.map((joker) => ({
      joker,
      active: true,
    })),
    manager: [],
  };
  const plays: (LeagueJokerPlay & { leagueId: string })[] = [];
  /** The trend each spy took when it was played, by `league:user:event` (#1518). */
  const spied = new Map<string, SpyLeader[]>();
  /** The stops asked (#2378), by game: `endsAt`, when they can no longer be cancelled. */
  const cuts: (Omit<JokerCut, "seconds"> & { game: JokerGame; endsAt: number })[] = [];
  let order = 0;
  const open = (eventId: string) => {
    const event = world.events.find((e) => e.id === eventId);
    return !!event && Date.parse(event.lockAt) > now().getTime();
  };
  const eventOf = (eventId: string) => world.events.find((e) => e.id === eventId);
  /** An event of the league is locked: its jokers no longer change (#2043). */
  const started = (league: { events: string[] }) =>
    league.events.some((id) => eventOf(id) && !open(id));
  /**
   * Back in the hand: a sabotage of a locked event that missed (the target hit already, or gone),
   * a chrono of an event scored without the winner's mark.
   */
  const missed = (play: LeagueJokerPlay & { leagueId: string }) => {
    if (play.joker === "chrono") {
      return !!world.scored?.includes(play.eventId) && !eventOf(play.eventId)?.winnerMarked;
    }
    if (play.joker !== "sabotage" || open(play.eventId)) return false;
    const members = world.leagues.find((l) => l.id === play.leagueId)?.members ?? [];
    const onEvent = plays.filter((p) => p.leagueId === play.leagueId && p.eventId === play.eventId);
    return !sabotageOutcomes(onEvent, (id) => members.includes(id)).find(
      (o) => o.userId === play.userId,
    )?.hit;
  };

  /** The cards of a joker on events not locked yet: the ones a stop gives back. */
  const openCards = (joker: string) => plays.filter((p) => p.joker === joker && open(p.eventId));

  return {
    session(options: { userId: string; isAdmin?: boolean }): LeagueJokerRepository {
      const { userId } = options;
      const leagueOf = (id: string) =>
        world.leagues.find((l) => l.id === id && l.members.includes(userId));
      const check = (leagueId: string, eventId: string): JokerOutcome | null => {
        if (!leagueOf(leagueId)) return "not_member";
        if (!open(eventId)) return "locked";
        return null;
      };
      return {
        async catalogue(game) {
          return catalogue[game].map((j) => ({ ...j }));
        },
        async setActive(game, joker, active) {
          if (!options.isAdmin) return "not_admin";
          const found = catalogue[game].find((j) => j.joker === joker);
          if (!found) return "unknown";
          // Turning a joker on stamps it « Nouveau » (#2043).
          if (active && !found.active) found.activatedAt = now().toISOString();
          found.active = active;
          return "saved";
        },
        // The fake keeps no points: nothing is measured. Its leagues are prediction leagues.
        async stats(game) {
          if (!options.isAdmin) return "not_admin";
          const leagues = game === "predictions" ? world.leagues : [];
          return catalogue[game].map(({ joker }) => {
            const having = leagues.filter((l) => l.jokers.includes(joker));
            const told = leagues.filter(
              (l) => !l.isPublic && !started(l) && !l.jokers.includes(joker),
            );
            const cards = plays.filter((p) => p.joker === joker && !open(p.eventId) && !missed(p));
            return {
              joker,
              leagues: having.length,
              told: told.length,
              others: leagues.length - told.length,
              played: cards.length,
              playedLeagues: new Set(cards.map((p) => p.leagueId)).size,
              measured: 0,
              points: null,
              winners: 0,
            };
          });
        },
        async cuts(game) {
          if (!options.isAdmin) return "not_admin";
          return cuts
            .filter((c) => c.game === game)
            .map(({ id, joker, reason, done, cards, endsAt }) => ({
              id,
              joker,
              reason,
              done,
              seconds: done ? 0 : Math.max(0, Math.ceil((endsAt - now().getTime()) / 1000)),
              cards: done ? cards : openCards(joker).length,
            }));
        },
        async cut(game, joker, { reason, announcement }) {
          if (!options.isAdmin) return "not_admin";
          const found = catalogue[game].find((j) => j.joker === joker);
          if (!found) return "unknown";
          if (!found.active || cuts.some((c) => c.game === game && c.joker === joker)) {
            return "already_off";
          }
          if (!announcement.title.trim() || !announcement.subtitle.trim()) return "invalid";
          cuts.push({
            id: crypto.randomUUID(),
            game,
            joker,
            reason,
            done: false,
            cards: 0,
            endsAt: now().getTime() + 10_000,
          });
          return "planned";
        },
        async cancelCut(id) {
          if (!options.isAdmin) return "not_admin";
          const i = cuts.findIndex((c) => c.id === id && !c.done && c.endsAt > now().getTime());
          if (i < 0) return "too_late";
          cuts.splice(i, 1);
          return "cancelled";
        },
        async finishCut(id) {
          if (!options.isAdmin) return "not_admin";
          const cut = cuts.find((c) => c.id === id && (c.done || c.endsAt <= now().getTime()));
          if (!cut) return "waiting";
          if (cut.done) return "done";
          catalogue[cut.game].find((j) => j.joker === cut.joker)!.active = false;
          const back = openCards(cut.joker);
          for (const play of back) plays.splice(plays.indexOf(play), 1);
          Object.assign(cut, { done: true, cards: back.length });
          return "done";
        },
        async restore(game, joker) {
          if (!options.isAdmin) return "not_admin";
          const i = cuts.findIndex((c) => c.game === game && c.joker === joker && c.done);
          if (i < 0) return "unknown";
          cuts.splice(i, 1);
          // Not a new joker: `activatedAt` stays.
          catalogue[game].find((j) => j.joker === joker)!.active = true;
          return "saved";
        },
        async leagueJokers(leagueId) {
          const off = catalogue.predictions.filter((j) => !j.active).map((j) => j.joker);
          return (leagueOf(leagueId)?.jokers ?? []).filter((j) => !off.includes(j));
        },
        async setLeagueJokers(leagueId, jokers) {
          const league = leagueOf(leagueId);
          if (!league || league.ownerId !== userId) return "not_owner";
          if (league.isPublic || started(league)) return "frozen";
          const active = catalogue.predictions.filter((j) => j.active).map((j) => j.joker);
          if (!validateJokerChoice(jokers, active).ok) return "invalid";
          league.jokersSeenAt = now().toISOString();
          // A card taken out leaves the podiums it was put on.
          for (let i = plays.length - 1; i >= 0; i--) {
            if (plays[i]!.leagueId === leagueId && !jokers.includes(plays[i]!.joker)) {
              plays.splice(i, 1);
            }
          }
          league.jokers = [...jokers];
          return "saved";
        },
        async jokersEditable(leagueId) {
          const league = leagueOf(leagueId);
          return !!league && !league.isPublic && !started(league);
        },
        async newJokers(leagueId) {
          const league = leagueOf(leagueId);
          if (!league || league.ownerId !== userId || league.isPublic || started(league)) return [];
          const since = Date.parse(league.jokersSeenAt ?? league.createdAt ?? "1970-01-01");
          return catalogue.predictions
            .filter(
              (j) =>
                j.active &&
                !!j.activatedAt &&
                Date.parse(j.activatedAt) > since &&
                !league.jokers.includes(j.joker),
            )
            .map((j) => j.joker);
        },
        async plays(leagueId) {
          if (!leagueOf(leagueId)) return [];
          return plays
            .filter(
              (p) =>
                p.leagueId === leagueId &&
                (p.userId === userId ||
                  (!open(p.eventId) &&
                    (p.joker !== "sabotage" || !!world.scored?.includes(p.eventId)))),
            )
            .map((p) => ({
              userId: p.userId,
              eventId: p.eventId,
              joker: p.joker,
              playedAt: p.playedAt,
              ...(p.target ? { target: p.target } : {}),
              ...(p.mark != null ? { mark: p.mark } : {}),
              ...(missed(p) ? { failed: true } : {}),
            }));
        },
        async play(leagueId, eventId, joker, target, mark) {
          const refused = check(leagueId, eventId);
          if (refused) return refused;
          const league = leagueOf(leagueId)!;
          const mine = plays.filter((p) => p.leagueId === leagueId && p.userId === userId);
          const turnedOn = catalogue.predictions.some((j) => j.joker === joker && j.active);
          if (
            !league.jokers.includes(joker) ||
            !turnedOn ||
            mine.some((p) => p.joker === joker && p.eventId !== eventId && !missed(p))
          ) {
            return "not_available";
          }
          const counted = world.counted.includes(`${leagueId}:${userId}:${eventId}`);
          if (!league.events.includes(eventId) || !counted) return "not_in_league";
          const aimed = joker === "sabotage";
          if (
            aimed !== !!target ||
            (aimed && (target === userId || !league.members.includes(target!)))
          ) {
            return "bad_target";
          }
          const points = league.members.map((id) => ({
            userId: id,
            points: league.points?.[id] ?? 0,
          }));
          if (joker === "mirror" && !mirrorAllowed(points, userId)) return "mirror_top";
          const event = eventOf(eventId)!;
          const { name, family, unit } = event.discipline ?? HUNDRED_METRES;
          const timed = joker === "chrono";
          if (
            timed !== (mark != null) ||
            (timed && !isInRange(mark!, markRange(unit, family, name)))
          ) {
            return "bad_mark";
          }
          const greyed = !cocoricoAllowed({
            national: !!event.national,
            countries: event.countries ?? [FRANCE],
          });
          if (joker === "cocorico" && greyed) return "cocorico_off";
          const onEvent = mine.find((p) => p.eventId === eventId);
          if (
            onEvent?.joker === joker &&
            (onEvent.target ?? null) === (target ?? null) &&
            (onEvent.mark ?? null) === (mark ?? null)
          ) {
            return "done";
          }
          if (onEvent?.joker === "spy") return "spy_spent";
          if (joker === "spy") {
            const podiums = (world.podiums?.[eventId] ?? [])
              .filter((p) => league.members.includes(p.userId))
              .map((p) => ({ podium: p.podium, mine: p.userId === userId }));
            if (podiums.filter((p) => !p.mine).length < SPY_MIN_OTHERS) return "spy_too_early";
            spied.set(`${leagueId}:${userId}:${eventId}`, spyLeaders(placePicks(podiums)));
          }
          if (onEvent) plays.splice(plays.indexOf(onEvent), 1);
          // Put down in order: the fake's clock is the order of the calls.
          const playedAt = new Date(Date.UTC(2026, 0, 1) + order++ * 1000).toISOString();
          plays.push({
            leagueId,
            userId,
            eventId,
            joker,
            playedAt,
            ...(aimed ? { target } : {}),
            ...(timed ? { mark } : {}),
          });
          return "done";
        },
        async remove(leagueId, eventId) {
          const refused = check(leagueId, eventId);
          if (refused) return refused;
          const onEvent = plays.find(
            (p) => p.leagueId === leagueId && p.userId === userId && p.eventId === eventId,
          );
          if (onEvent?.joker === "spy") return "spy_spent";
          if (onEvent) plays.splice(plays.indexOf(onEvent), 1);
          return "done";
        },
        async spyTrend(leagueId, eventId) {
          if (!leagueOf(leagueId)) throw new UseCaseError("LEAGUE_NOT_FOUND");
          const kept = spied.get(`${leagueId}:${userId}:${eventId}`);
          if (!kept) throw new UseCaseError("JOKER_NOT_AVAILABLE");
          return kept.map((p) => ({ ...p }));
        },
      };
    },
  };
}
