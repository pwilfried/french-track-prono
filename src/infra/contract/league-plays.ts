import { expect } from "vitest";

import type { LeagueJokerPlay } from "@/application/league-jokers";

import { sql } from "./database";

/** The winner's mark of the chrono put down in the test worlds. */
export const TEST_CHRONO_MARK = 10.85;

const byJoker = (plays: readonly LeagueJokerPlay[]) =>
  [...plays].sort((a, b) => a.joker.localeCompare(b.joker));

/**
 * The jokers a moment or a trophy counts are those of the league's ranking (#1271): `memberId`
 * sabotaged `otherId`, who played a chrono, each with its target, mark and when it was put down.
 */
export function expectRankingPlays(
  plays: readonly LeagueJokerPlay[] | undefined,
  w: { memberId: string; otherId: string; eventId: string; rankingPlays: LeagueJokerPlay[] },
) {
  expect(byJoker(plays ?? [])).toEqual(byJoker(w.rankingPlays));
  expect(byJoker(plays ?? [])).toEqual([
    expect.objectContaining({
      userId: w.otherId,
      eventId: w.eventId,
      joker: "chrono",
      mark: TEST_CHRONO_MARK,
      playedAt: expect.any(String),
    }),
    expect.objectContaining({
      userId: w.memberId,
      eventId: w.eventId,
      joker: "sabotage",
      target: w.otherId,
      playedAt: expect.any(String),
    }),
  ]);
}

/** The jokers of {@link expectRankingPlays}, put down in a league of the local Supabase. */
export function playTestJokers(
  leagueId: string,
  eventId: string,
  saboteur: string,
  target: string,
) {
  sql(`insert into league_jokers (league_id, kind)
       values ('${leagueId}', 'sabotage'), ('${leagueId}', 'chrono') on conflict do nothing`);
  sql(`insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, mark)
       values ('${leagueId}', '${saboteur}', '${eventId}', 'sabotage', '${target}', null),
              ('${leagueId}', '${target}', '${eventId}', 'chrono', null, ${TEST_CHRONO_MARK})`);
}

/** The same jokers in a fake world. */
export const fakeTestPlays = (
  eventId: string,
  saboteur: string,
  target: string,
): LeagueJokerPlay[] => [
  {
    userId: saboteur,
    eventId,
    joker: "sabotage",
    target,
    playedAt: "2026-11-15T17:00:00.000Z",
  },
  {
    userId: target,
    eventId,
    joker: "chrono",
    mark: TEST_CHRONO_MARK,
    playedAt: "2026-11-15T17:01:00.000Z",
  },
];
