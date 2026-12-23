import {
  disciplineDetail,
  newPersonalBest,
  personalBestGroups,
  personalBests,
  type DisciplineDetail,
  type PbFinal,
  type NewPersonalBest,
  type PersonalBest,
  type PersonalBestGroup,
} from "@/domain/personal-best";
import { seasonOf, type SeasonCutover } from "@/domain/season";

/**
 * Port: the signed-in player's finals with their points in the general ranking (#1828). Real
 * adapter = the Supabase function `my_finals` (the caller's own lines, from the session), fake = in
 * memory. Nothing is ever written: the PBs are worked out on every read.
 */
export interface MyFinalsReader {
  read(): Promise<PbFinal[]>;
}

/** « Mes PB »: every PB of the player, by family of the band. */
export type MyPersonalBests = {
  bests: PersonalBest[];
  groups: PersonalBestGroup[];
  /** The PB set on the latest final, for the entry on the profile; null without a final. */
  latest: PersonalBest | null;
};

export function getMyPersonalBests(ports: { finals: MyFinalsReader }) {
  return {
    async execute(): Promise<MyPersonalBests> {
      const bests = personalBests(await ports.finals.read());
      const latest = bests.reduce<PersonalBest | null>(
        (last, b) => (!last || b.final.startsAt > last.final.startsAt ? b : last),
        null,
      );
      return { bests, groups: personalBestGroups(bests), latest };
    },
  };
}

/** The page of one discipline: PB, SB of the season of `today`, the finals latest first. */
export function getPersonalBestDetail(ports: { finals: MyFinalsReader }) {
  return {
    async execute(input: {
      discipline: string;
      today: string;
      cutover: SeasonCutover;
    }): Promise<(DisciplineDetail & { season: number }) | null> {
      const season = seasonOf(input.today, input.cutover);
      const detail = disciplineDetail(
        await ports.finals.read(),
        input.discipline,
        season,
        input.cutover,
      );
      return detail && { ...detail, season };
    },
  };
}

/** « PB ! » on the result of a final, or null when the score beats no earlier final. */
export function getNewPersonalBest(ports: { finals: MyFinalsReader }) {
  return {
    async execute(input: { eventId: string }): Promise<NewPersonalBest | null> {
      return newPersonalBest(await ports.finals.read(), input.eventId);
    },
  };
}
