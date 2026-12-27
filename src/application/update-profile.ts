import { validatePseudo } from "@/domain/profile";

import type { ProfileRepository } from "./create-profile";
import { UseCaseError } from "./errors";

/** The player changes their pseudo from their profile (#341); the bib is part of the outfit (#2581). */
export function updateProfile(ports: { profiles: ProfileRepository }) {
  return {
    async execute(input: { userId: string; pseudo: string }): Promise<void> {
      const pseudo = validatePseudo(input.pseudo);
      if (!pseudo.ok) throw new UseCaseError(pseudo.code);
      const outcome = await ports.profiles.update(input.userId, { pseudo: pseudo.pseudo });
      if (outcome === "pseudo_taken") throw new UseCaseError("PSEUDO_TAKEN");
    },
  };
}
