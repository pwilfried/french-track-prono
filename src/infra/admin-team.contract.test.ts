import { adminTeamContract } from "./contract/admin-team.contract";
import { sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";

import { createInMemoryAdminTeamStore, createSupabaseAdminTeamRepository } from "./index";

adminTeamContract("in-memory fake", async () => {
  const store = createInMemoryAdminTeamStore({
    players: [
      { id: "owner", pseudo: "Patron", admin: true, owner: true, secondFactor: true },
      { id: "admin", pseudo: "Adjoint", admin: true },
      { id: "fan", pseudo: "Fan2Sprint" },
      { id: "banned", pseudo: "Suspendu", suspended: true },
    ],
  });
  return {
    owner: store.session({ userId: "owner" }),
    admin: store.session({ userId: "admin" }),
    fan: store.session({ userId: "fan" }),
    ids: { owner: "owner", admin: "admin", fan: "fan" },
    pseudos: { fan: "Fan2Sprint", suspended: "Suspendu" },
    logged: async (kind, userId) =>
      store.log().filter((l) => l.kind === kind && l.userId === userId).length,
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  adminTeamContract("Supabase (local)", async () => {
    const [owner, admin, fan, suspended] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await Promise.all([promoteToAdmin(owner), promoteToAdmin(admin)]);
    // This test's owner, and no other (there is at most one).
    sql(`update profiles set is_owner = false where is_owner;
      update profiles set is_owner = true where id = '${owner.userId}';
      update profiles set blocked_at = now() where id = '${suspended.userId}'`);
    const pseudoOf = (id: string) => sql(`select pseudo from profiles where id = '${id}'`).trim();
    return {
      owner: createSupabaseAdminTeamRepository(owner.client),
      admin: createSupabaseAdminTeamRepository(admin.client),
      fan: createSupabaseAdminTeamRepository(fan.client),
      ids: { owner: owner.userId, admin: admin.userId, fan: fan.userId },
      pseudos: { fan: pseudoOf(fan.userId), suspended: pseudoOf(suspended.userId) },
      logged: async (kind, userId) =>
        Number(
          sql(`select count(*) from admin_actions
            where action = '${kind}' and payload ->> 'user_id' = '${userId}'`).trim(),
        ),
    };
  });
}
