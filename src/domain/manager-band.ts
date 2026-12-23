import { type Animal } from "./band";
import { type ManagerFamily } from "./manager-rules";

/**
 * The animal of the band that stands for a Manager family (#1483): the cheetah for the sprint,
 * the hare for the distance, the kangaroo for the jumps, the bear for the throws, the kangaroo
 * again for the field events together (#2099). The same four
 * animals head the families of the catalogue filters and of « Ton équipe se monte ».
 */
const ANIMAL_OF_FAMILY: Record<ManagerFamily, Animal> = {
  sprint: "guepard",
  distance: "lievre",
  field: "kangourou",
  jumps: "kangourou",
  throws: "ours",
};

export function managerFamilyAnimal(family: ManagerFamily): Animal {
  return ANIMAL_OF_FAMILY[family];
}
