import type { AdminTeamRepository, TeamMember } from "@/application/admin-team";
import { UseCaseError } from "@/application/errors";

type Player = {
  id: string;
  pseudo: string;
  admin?: boolean;
  owner?: boolean;
  suspended?: boolean;
  secondFactor?: boolean;
};

/**
 * Test double of the AdminTeamRepository port (#1297), with the rules of the SQL functions: any
 * admin reads the team, the owner alone adds or removes, the owner cannot be removed. Every
 * change is a security line of the log (`log()`).
 */
export function createInMemoryAdminTeamStore(seed: { players: Player[] }) {
  const players = seed.players.map((p) => ({ ...p }));
  const lines: { kind: "add_admin" | "remove_admin"; by: string; userId: string }[] = [];
  const find = (id: string) => players.find((p) => p.id === id);
  return {
    log: () => [...lines],
    session({ userId }: { userId: string }): AdminTeamRepository {
      const owner = () => {
        const me = find(userId);
        if (!me?.admin || !me.owner) throw new UseCaseError("NOT_OWNER");
      };
      return {
        async list() {
          if (!find(userId)?.admin) throw new UseCaseError("NOT_ADMIN");
          return players
            .filter((p) => p.admin)
            .map((p): TeamMember => ({
              id: p.id,
              pseudo: p.pseudo,
              bib: { number: 1, color: "blue" },
              role: p.owner ? "owner" : "admin",
              lastSignInAt: null,
              secondFactor: p.secondFactor ?? false,
            }));
        },
        async add(pseudo) {
          owner();
          const player = players.find(
            (p) => p.pseudo.toLowerCase() === pseudo.trim().toLowerCase(),
          );
          if (!player) throw new UseCaseError("ADMIN_PLAYER_UNKNOWN");
          if (player.admin) throw new UseCaseError("ADMIN_ALREADY");
          if (player.suspended) throw new UseCaseError("ADMIN_PLAYER_SUSPENDED");
          player.admin = true;
          lines.push({ kind: "add_admin", by: userId, userId: player.id });
        },
        async remove(id) {
          owner();
          const admin = find(id);
          if (!admin?.admin) throw new UseCaseError("ADMIN_UNKNOWN");
          if (admin.owner) throw new UseCaseError("OWNER_NOT_REMOVABLE");
          admin.admin = false;
          lines.push({ kind: "remove_admin", by: userId, userId: id });
        },
      };
    },
  };
}
