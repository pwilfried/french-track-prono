import type { AdminClub, ClubAdminRepository, ClubMerge } from "@/application/club-admin";
import { isBannedName } from "@/domain/banned-names";
import { matchesClub, searchKey } from "@/domain/club";

/** Test double of the ClubAdminRepository port: one store, a session per admin or not. */
type NewClub = Omit<AdminClub, "id" | "playerCount" | "createdAt">;

export function createInMemoryClubAdminStore(clubs: NewClub[] = []) {
  const all = new Map<string, AdminClub>();
  const add = (club: NewClub) => {
    const id = crypto.randomUUID();
    all.set(id, { ...club, id, playerCount: 0, createdAt: new Date().toISOString() });
    return id;
  };
  clubs.forEach(add);
  /** What an undo needs, newest last: a validation, or a merge with the club as it was. */
  type Change =
    | { kind: "validate"; id: string }
    | { kind: "merge"; line: ClubMerge; into: string; club: AdminClub };
  const changes: Change[] = [];
  return {
    add,
    /** A player chooses this club. */
    join(id: string) {
      const club = all.get(id);
      if (club) club.playerCount += 1;
    },
    session({ isAdmin }: { isAdmin: boolean }): ClubAdminRepository {
      return {
        async list(query, pendingOnly, limit = 50) {
          if (!isAdmin) return "not_admin";
          // Same word rule as the sign-up search; an empty query lists every club.
          const everyClub = searchKey(query) === "";
          return [...all.values()]
            .filter((c) => (!pendingOnly || !c.validated) && (everyClub || matchesClub(query, c)))
            .sort(
              (a, b) =>
                Number(a.validated) - Number(b.validated) || a.name.localeCompare(b.name, "fr"),
            )
            .slice(0, limit === "all" ? undefined : Math.min(Math.max(limit, 1), 5000))
            .map((c) => ({ ...c }));
        },
        async save(id, club) {
          if (!isAdmin) return "not_admin";
          if (isBannedName(club.name) || isBannedName(club.city)) return "banned";
          if (id === null) return add({ ...club, source: "admin", validated: true });
          const found = all.get(id);
          if (!found) return "unknown";
          Object.assign(found, club);
          return id;
        },
        async validate(id) {
          if (!isAdmin) return "not_admin";
          const found = all.get(id);
          if (!found) return "unknown";
          if (!found.validated) changes.push({ kind: "validate", id });
          found.validated = true;
          return "done";
        },
        async remove(id) {
          if (!isAdmin) return "not_admin";
          return all.delete(id) ? "done" : "unknown";
        },
        async merge(fromId, intoId) {
          if (!isAdmin) return "not_admin";
          if (fromId === intoId) return "same";
          const from = all.get(fromId);
          const into = all.get(intoId);
          if (!from || !into) return "unknown";
          into.playerCount += from.playerCount;
          all.delete(fromId);
          into.validated = true;
          changes.push({
            kind: "merge",
            into: intoId,
            club: from,
            line: {
              id: crypto.randomUUID(),
              name: from.name,
              players: from.playerCount,
              at: new Date().toISOString(),
            },
          });
          return from.playerCount;
        },
        async merges(clubId) {
          if (!isAdmin) return "not_admin";
          return changes
            .flatMap((c) => (c.kind === "merge" && c.into === clubId ? [c.line] : []))
            .reverse();
        },
        async undo(clubId) {
          if (!isAdmin) return "not_admin";
          const index = changes.findLastIndex((c) =>
            c.kind === "validate" ? c.id === clubId : c.club.id === clubId,
          );
          if (index < 0) return "unknown";
          const [change] = changes.splice(index, 1);
          if (change.kind === "validate") {
            const found = all.get(change.id);
            if (!found?.validated) return "changed";
            found.validated = false;
            return "done";
          }
          const into = all.get(change.into);
          if (!into || all.has(change.club.id)) return "changed";
          into.playerCount -= change.club.playerCount;
          all.set(change.club.id, change.club);
          return "done";
        },
      };
    },
  };
}
