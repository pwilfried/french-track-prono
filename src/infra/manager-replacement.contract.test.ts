import { describe, it } from "vitest";

import { managerSeasonCompetitions, seedAthletes, sql } from "./contract/database";
import { managerReplacementContract } from "./contract/manager-replacement.contract";
import { signedInPlayer, TEST_OUTFIT } from "./contract/test-player";
import {
  createInMemoryManagerReplacementStore,
  createSupabaseManagerReplacementRepository,
} from "./index";

const outfit = TEST_OUTFIT;

managerReplacementContract("in-memory fake", async () => {
  const store = createInMemoryManagerReplacementStore([
    { userId: "creator", pseudo: "Créatrice", outfit },
    { userId: "leaving", pseudo: "Partant", outfit },
    { userId: "participant", pseudo: "Restant", outfit },
    { userId: "invitee", pseudo: "Remplaçant", outfit },
    { userId: "stranger", pseudo: "Inconnu", outfit },
  ]);
  store.addLeague({
    id: "league-1",
    name: "Les Relayeurs",
    ownerId: "creator",
    mercatoOpen: true,
    members: ["creator", "leaving", "participant"],
  });
  return {
    leagueId: "league-1",
    leavingId: "leaving",
    leavingPseudo: "Partant",
    creatorId: "creator",
    creatorPseudo: "Créatrice",
    inviteePseudo: "Remplaçant",
    inviteeId: "invitee",
    participantId: "participant",
    activate: async (userId: string) => store.activate("league-1", userId),
    leaving: store.session("leaving"),
    creator: store.session("creator"),
    participant: store.session("participant"),
    invitee: store.session("invitee"),
    stranger: store.session("stranger"),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  managerReplacementContract("Supabase (local)", async () => {
    const [creator, leaving, participant, invitee, stranger] = await Promise.all(
      Array.from({ length: 5 }, () => signedInPlayer(url, key)),
    );
    const competitions = managerSeasonCompetitions(6)
      .map((id) => `'${id}'`)
      .join(", ");
    const leagueId = sql(`
      with l as (
        insert into manager_leagues (name, owner_id, rules, competition_ids, mercato_opened_at)
        values ('Les Relayeurs', '${creator.userId}', '{}', array[${competitions}]::uuid[], now())
        returning id
      ), m as (
        insert into manager_members (league_id, user_id)
        select l.id, u from l, unnest(array['${creator.userId}', '${leaving.userId}',
          '${participant.userId}']::uuid[]) u
      )
      select id from l`);
    const pseudo = (id: string) => sql(`select pseudo from profiles where id = '${id}'`);
    return {
      leagueId,
      leavingId: leaving.userId,
      leavingPseudo: pseudo(leaving.userId),
      creatorId: creator.userId,
      creatorPseudo: pseudo(creator.userId),
      inviteePseudo: pseudo(invitee.userId),
      inviteeId: invitee.userId,
      participantId: participant.userId,
      // A bid won at the mercato: an athlete of the seed, on a round of the league.
      activate: async (userId: string) => {
        sql(`insert into manager_rounds (league_id, round, ends_at)
             values ('${leagueId}', 1, now()) on conflict do nothing`);
        sql(`insert into manager_awards (league_id, athlete_id, user_id, amount, round)
             select '${leagueId}', id, '${userId}', 10, 1 from (${seedAthletes} limit 1) a`);
      },
      leaving: createSupabaseManagerReplacementRepository(leaving.client),
      creator: createSupabaseManagerReplacementRepository(creator.client),
      participant: createSupabaseManagerReplacementRepository(participant.client),
      invitee: createSupabaseManagerReplacementRepository(invitee.client),
      stranger: createSupabaseManagerReplacementRepository(stranger.client),
    };
  });
} else {
  describe("Supabase Manager replacement repository", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
