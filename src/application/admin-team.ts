import type { Bib } from "@/domain/bib";
import { PSEUDO_MAX_LENGTH } from "@/domain/profile";

import { UseCaseError } from "./errors";

/** Someone who can open the back-office (#1297). */
export type TeamMember = {
  id: string;
  pseudo: string;
  bib: Bib;
  /** The owner alone adds or removes an admin, and cannot be removed. */
  role: "owner" | "admin";
  /** ISO 8601; null if never signed in. */
  lastSignInAt: string | null;
  /** The authenticator app is set up: without it, the back-office stays closed. */
  secondFactor: boolean;
};

/**
 * Port: the admin team. Real adapter = Supabase (the admin's own session, SQL functions reserved
 * to the owner), fake = in memory. Each refusal is a UseCaseError: NOT_ADMIN (list), NOT_OWNER,
 * ADMIN_PLAYER_UNKNOWN, ADMIN_ALREADY, ADMIN_PLAYER_SUSPENDED (add), ADMIN_UNKNOWN, OWNER_NOT_REMOVABLE
 * (remove), ADMIN_TEAM_UNAVAILABLE.
 */
export interface AdminTeamRepository {
  list(): Promise<TeamMember[]>;
  /** Gives the back-office to the player with this pseudo (any case); logged. */
  add(pseudo: string): Promise<void>;
  /** Takes it back from this admin; logged. */
  remove(userId: string): Promise<void>;
}

/** The team page: the owner first, then the admins by pseudo. */
export function listAdminTeam(ports: { team: AdminTeamRepository }) {
  return {
    async execute(): Promise<TeamMember[]> {
      const members = await ports.team.list();
      return [...members].sort(
        (a, b) =>
          Number(b.role === "owner") - Number(a.role === "owner") ||
          a.pseudo.localeCompare(b.pseudo, "fr", { sensitivity: "base" }),
      );
    },
  };
}

/** « + Ajouter un admin »: a pseudo, and the owner's confirmation that they trust this person. */
export function addAdmin(ports: { team: AdminTeamRepository }) {
  return {
    async execute(input: { pseudo: string; confirmed: boolean }) {
      if (!input.confirmed) throw new UseCaseError("ADMIN_CONFIRM_REQUIRED");
      const pseudo = input.pseudo.trim();
      if (!pseudo || pseudo.length > PSEUDO_MAX_LENGTH) throw new UseCaseError("PSEUDO_INVALID");
      await ports.team.add(pseudo);
    },
  };
}

/** « Retirer »: the owner takes the back-office back from an admin. */
export function removeAdmin(ports: { team: AdminTeamRepository }) {
  return {
    async execute(input: { userId: string }) {
      const userId = input.userId.trim();
      if (!userId) throw new UseCaseError("ADMIN_UNKNOWN");
      await ports.team.remove(userId);
    },
  };
}
