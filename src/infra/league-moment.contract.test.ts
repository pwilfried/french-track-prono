import { describe, it } from "vitest";

import { createTestEvent, sql } from "./contract/database";
import { leagueMomentContract } from "./contract/league-moment.contract";
import { fakeTestPlays, playTestJokers } from "./contract/league-plays";
import { promoteToAdmin, signedInPlayer, TEST_OUTFIT } from "./contract/test-player";
import {
  createInMemoryLeagueMomentStore,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueMomentRepository,
} from "./index";

leagueMomentContract("in-memory fake", async () => {
  const store = createInMemoryLeagueMomentStore({
    leagues: [
      {
        id: "friends",
        competitionSlugs: ["meeting"],
        members: [{ userId: "ana" }, { userId: "bob" }],
        jokerPlays: fakeTestPlays("100m", "ana", "bob"),
      },
    ],
    pseudos: { ana: "Ana", bob: "Bob" },
    outfit: TEST_OUTFIT,
    events: {
      "100m": {
        startsAt: "2026-11-15T19:00:00.000Z",
        discipline: "100 m",
        gender: "F",
        competitionName: "Meeting",
      },
    },
  });
  return {
    admin: store.as("admin", { admin: true }),
    member: store.as("ana"),
    other: store.as("bob"),
    outsider: store.as("cid"),
    leagueId: "friends",
    competitionSlug: "meeting",
    competitionName: "Meeting",
    memberId: "ana",
    memberPseudo: "Ana",
    otherId: "bob",
    otherPseudo: "Bob",
    eventId: "100m",
    rankingPlays: fakeTestPlays("100m", "ana", "bob"),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  leagueMomentContract("Supabase (local)", async () => {
    const [admin, member, other, outsider] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    const { competitionSlug, eventId } = createTestEvent();
    const leagueId = sql(`with l as (
        insert into leagues (name, owner_id) values ('Ligue du fil', '${member.userId}') returning id
      ), m as (
        insert into league_members (league_id, user_id, role)
        select id, '${member.userId}'::uuid, 'owner'::league_role from l
        union all select id, '${other.userId}'::uuid, 'member'::league_role from l
      ), c as (
        insert into league_competitions (league_id, competition_id)
        select l.id, c.id from l, competitions c where c.slug = '${competitionSlug}'
      )
      select id from l`).trim();
    playTestJokers(leagueId, eventId, member.userId, other.userId);
    return {
      admin: createSupabaseLeagueMomentRepository(admin.client),
      member: createSupabaseLeagueMomentRepository(member.client),
      other: createSupabaseLeagueMomentRepository(other.client),
      outsider: createSupabaseLeagueMomentRepository(outsider.client),
      leagueId,
      competitionSlug,
      competitionName: sql(
        `select name from competitions where slug = '${competitionSlug}'`,
      ).trim(),
      memberId: member.userId,
      memberPseudo: sql(`select pseudo from profiles where id = '${member.userId}'`).trim(),
      otherId: other.userId,
      otherPseudo: sql(`select pseudo from profiles where id = '${other.userId}'`).trim(),
      eventId,
      rankingPlays: await createSupabaseLeagueJokerRepository(admin.client).plays(leagueId),
    };
  });
} else {
  describe("Supabase league moment repository", () => {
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
