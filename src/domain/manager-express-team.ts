/**
 * Manager express (#2040): the player's team for a published evening. One athlete per event of the
 * evening, from those the admin priced, within the evening's credits (its own setting, never a
 * constant). Same checks, in the same order, as save_express_team in the database.
 */

/** An athlete the admin priced for an event; `withdrawn`: a withdrawal announced (DNS). */
export type ExpressOfferAthlete = { athleteId: string; price: number; withdrawn: boolean };

/** What a player may pick from: the evening's credits, its lock and its priced athletes. */
export type ExpressOffer = {
  budget: number;
  lockAt: string;
  events: { eventId: string; athletes: ExpressOfferAthlete[] }[];
};

export type ExpressPick = { eventId: string; athleteId: string };

/** Why a team cannot be saved, in the order they are checked. */
export type ExpressTeamProblem = "locked" | "events" | "athlete" | "withdrawn" | "budget";

const priced = (offer: ExpressOffer, pick: ExpressPick) =>
  offer.events
    .find((e) => e.eventId === pick.eventId)
    ?.athletes.find((a) => a.athleteId === pick.athleteId);

/** The credits the picks cost (an athlete not on the list costs nothing). */
export function expressSpent(offer: ExpressOffer, picks: ExpressPick[]): number {
  return picks.reduce((total, pick) => total + (priced(offer, pick)?.price ?? 0), 0);
}

/** How many athletes are still to choose: one per event without a pick. */
export function expressMissing(offer: ExpressOffer, picks: ExpressPick[]): number {
  return offer.events.filter((e) => !picks.some((p) => p.eventId === e.eventId)).length;
}

/** The first reason the team cannot be saved, or null when it can. */
export function expressTeamProblem(
  offer: ExpressOffer,
  picks: ExpressPick[],
  now: Date,
): ExpressTeamProblem | null {
  if (Date.parse(offer.lockAt) <= now.getTime()) return "locked";
  const events = new Set(picks.map((p) => p.eventId));
  if (
    picks.length !== offer.events.length ||
    events.size !== picks.length ||
    !offer.events.every((e) => events.has(e.eventId))
  )
    return "events";
  const athletes = picks.map((p) => priced(offer, p));
  if (athletes.some((a) => a === undefined)) return "athlete";
  if (athletes.some((a) => a!.withdrawn)) return "withdrawn";
  if (expressSpent(offer, picks) > offer.budget) return "budget";
  return null;
}
