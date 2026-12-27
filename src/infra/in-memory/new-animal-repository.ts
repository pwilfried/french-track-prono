import type { NewAnimal, NewAnimalRepository } from "@/application/new-animals";
import type { Animal } from "@/domain/band";

/** Test double of the NewAnimalRepository port: `won` is what the signed-in player won. */
export function createInMemoryNewAnimalRepository(
  won: readonly NewAnimal[] = [],
): NewAnimalRepository {
  const seen = new Set<Animal>();
  return {
    async mine() {
      return won.filter((w) => w.animal !== "lievre" && !seen.has(w.animal));
    },
    async markSeen(animals) {
      for (const animal of animals) seen.add(animal);
    },
  };
}
