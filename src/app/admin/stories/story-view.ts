import type { AdminEvenings, EveningBlock } from "@/application/admin-evenings";
import type { StoryBoardTile } from "@/components/admin/story-board";
import {
  STORY_MIN_PREDICTIONS,
  storyTiles,
  type EveningStory,
  type StoryFinal,
  type StoryTile,
  type StoryVisual,
} from "@/domain/evening-story";
import { competitionDay, parisDay } from "@/domain/competition";
import type { Round } from "@/domain/rounds";

import { messages } from "../../messages.fr";

const text = messages.adminStories;

/** `from` is the competition page the admin came from; without it, « Soirées ». */
export type Evening = { competition: string; day: string; from?: string };

/** The address of the page, on an evening and possibly one of its images. */
export function storiesHref(evening: Evening, visual?: StoryVisual, finalId?: string): string {
  const query = new URLSearchParams({ competition: evening.competition, jour: evening.day });
  if (evening.from) query.set("depuis", evening.from);
  if (visual) query.set("visuel", visual);
  if (finalId) query.set("finale", finalId);
  return `/admin/stories?${query}`;
}

const imageSrc = (evening: Evening, visual: StoryVisual, final: StoryFinal | null) => {
  const query = new URLSearchParams({ competition: evening.competition, jour: evening.day });
  if (final) query.set("finale", final.eventId);
  return `/admin/stories/${visual}?${query}`;
};

const eventName = (final: StoryFinal) => messages.events.name(final.discipline, final.gender);

function why(tile: StoryTile & { ready: false }): string {
  const { gap, final } = tile;
  switch (gap.reason) {
    case "NOT_LOCKED":
      return text.lockAt(final!.lockAt);
    case "NO_RESULT":
      return text.noResult(eventName(final!));
    case "NOT_SCORED":
      return text.notScored(eventName(final!));
    case "TOO_FEW_PREDICTIONS":
      // The recap counts the predictions of the evening, the other images the players of a final.
      return (tile.visual === "bilan" ? text.tooFewOnEvening : text.tooFew)(
        gap.predictions,
        STORY_MIN_PREDICTIONS,
      );
    case "PODIUM_INCOMPLETE":
      return text.podiumIncomplete(eventName(final!));
    case "NO_CHALLENGE":
      return text.noChallenge;
    case "CANCELLED":
      return text.cancelled;
    case "FINALS_LEFT":
      return text.finalsLeft(gap.left);
  }
}

/** Under the name of an image: its final, or how many the evening has. */
function subtitle(tile: StoryTile, finals: number): string {
  if (!tile.ready && tile.gap.reason === "NOT_LOCKED") return text.upcomingFinal;
  if (tile.final) return eventName(tile.final);
  return tile.ready ? text.finals(finals) : text.programme(finals);
}

/**
 * The four images of an evening as the page draws them. `opened` is the image on screen and the
 * final asked for it: a final it cannot be drawn for gives the proposed one.
 */
export function storyBoardTiles(
  story: EveningStory,
  evening: Evening,
  opened: { visual?: string; finalId?: string },
): StoryBoardTile[] {
  const finals = story.finals.filter((f) => {
    const p = f.playersPodium;
    return p.ready || p.gap.reason !== "CANCELLED";
  }).length;
  return storyTiles(story).map((tile) => {
    const { visual } = tile;
    const chosen =
      visual === opened.visual ? tile.choices.find((f) => f.eventId === opened.finalId) : undefined;
    const shown = chosen ? { ...tile, final: chosen } : tile;
    const base = {
      id: visual,
      name: text.names[visual],
      event: subtitle(shown, finals),
      fileName: text.fileName(evening.day, visual),
    };
    if (!shown.ready) {
      return { ...base, ready: false, title: text.waits[shown.gap.reason], why: why(shown) };
    }
    return {
      ...base,
      ready: true,
      src: imageSrc(evening, visual, shown.final),
      href: storiesHref(evening, visual),
      choice:
        visual !== "bilan" && shown.choices.length > 1
          ? {
              hint: text.hints[visual],
              value: shown.final!.eventId,
              options: shown.choices.map((f) => ({
                value: f.eventId,
                label: eventName(f),
                href: storiesHref(evening, visual, f.eventId),
              })),
            }
          : null,
    };
  });
}

/** A published evening with a final left to tell: `admin_evening_story()` refuses a draft. */
export function hasStories(block: EveningBlock): boolean {
  return (
    !block.draft &&
    hasStoryFinal(
      block.rows.map(({ event }) => ({ round: event.round, cancelled: !!event.cancellation })),
    )
  );
}

/** An evening has stories to tell with at least one final that is not cancelled. */
export function hasStoryFinal(events: readonly { round: Round; cancelled?: boolean }[]): boolean {
  return events.some((e) => e.round === "final" && !e.cancelled);
}

/**
 * The evening the « Stories » link of each day of a programme opens (#3054), by day: days are true
 * Paris dates, stories go by evening. An evening is linked from its own day, or, when nothing runs
 * that day (a first final at 3:30 am), from the day of its finals.
 */
export function storyEveningsByDay(
  events: readonly { startsAt: string; round: Round; cancelled?: boolean }[],
): Map<string, string> {
  const days = new Set(events.map((e) => parisDay(e.startsAt)));
  const evenings = new Map<string, string>();
  for (const e of events) {
    if (!hasStoryFinal([e])) continue;
    const evening = competitionDay(e.startsAt);
    if (days.has(evening)) evenings.set(evening, evening);
    else if (!evenings.has(parisDay(e.startsAt))) evenings.set(parisDay(e.startsAt), evening);
  }
  return evenings;
}

/** An evening of the choice, as `admin-evenings` lists them: those with stories. */
export function storyEvenings(evenings: AdminEvenings) {
  return Object.values(evenings.tabs)
    .flat()
    .filter(hasStories)
    .map((b) => ({
      competition: b.competitionSlug,
      day: b.day,
      label: text.eveningOption(b.competitionName, b.date, b.when),
    }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.label.localeCompare(b.label));
}
