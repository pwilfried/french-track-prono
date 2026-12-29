import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { getEveningStory } from "@/application/evening-story";
import { NavSelect, StoryBoard } from "@/components/admin/story-board";
import { ErrorNotice } from "@/components/error-notice";
import { competitionDay, isDay } from "@/domain/competition";
import { eveningDates } from "@/domain/evening-date";
import { nothingLocked, type EveningStory } from "@/domain/evening-story";
import { createSupabaseEveningStoryReader } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { loadAdminEvenings } from "../evenings";
import { adminOnly } from "../guard";
import { storiesHref, storyBoardTiles, storyEvenings, type Evening } from "./story-view";

const text = messages.adminStories;

async function load(
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
  { competition, day }: Evening,
): Promise<EveningStory | "STORY_UNAVAILABLE" | "STORY_EVENING_UNKNOWN"> {
  if (!isDay(day)) return "STORY_EVENING_UNKNOWN";
  try {
    return await getEveningStory({ story: createSupabaseEveningStoryReader(client) }).execute({
      competitionSlug: competition,
      day,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return error.code === "STORY_EVENING_UNKNOWN" ? error.code : "STORY_UNAVAILABLE";
  }
}

/**
 * Back-office « Stories » (#2618): the images of an evening to publish, opened from « Soirées » or
 * from the page of a competition (#2917, `depuis`).
 * Without an evening in the address, the latest one begun.
 */
export default async function StoriesPage({
  searchParams,
}: {
  searchParams: Promise<{
    competition?: string;
    jour?: string;
    depuis?: string;
    visuel?: string;
    finale?: string;
  }>;
}) {
  const { client } = await adminOnly();
  const { competition, jour, depuis, visuel, finale } = await searchParams;
  // A competition slug only: it becomes the address of « Retour ».
  const from = depuis && /^[a-z0-9-]{1,200}$/.test(depuis) ? depuis : undefined;
  const now = new Date();
  const listed = await loadAdminEvenings(client, now);
  const evenings = listed === "error" ? [] : storyEvenings(listed);
  const today = competitionDay(now.toISOString());
  const chosen =
    competition && jour
      ? { competition, day: jour }
      : (evenings.findLast((e) => e.day <= today) ?? evenings[0]);
  const evening = chosen && { ...chosen, from };

  const choice = (list: (Evening & { label: string })[]) =>
    list.map((e) => ({
      value: `${e.competition} ${e.day}`,
      label: e.label,
      href: storiesHref({ ...e, from }),
    }));
  const story = evening ? await load(client, evening) : null;
  const back = from
    ? { href: `/admin/competitions/${from}`, label: text.backToCompetition }
    : { href: "/admin", label: text.back };
  if (!evening || !story || typeof story === "string") {
    return (
      <AdminShell title={text.title} back={back} section="results">
        {story === "STORY_UNAVAILABLE" || (!evening && listed === "error") ? (
          <ErrorNotice
            retryHref={evening ? storiesHref(evening) : "/admin/stories"}
            message={messages.errors.STORY_UNAVAILABLE}
          />
        ) : (
          <div className="flex flex-col items-start gap-2 rounded-card bg-muted p-4">
            <p>{story ? messages.errors.STORY_EVENING_UNKNOWN : text.noEvening}</p>
            {evenings.length > 0 && (
              <div className="w-full">
                <NavSelect
                  label={text.evening}
                  value=""
                  options={[
                    { value: "", label: text.chooseEvening, href: "/admin/stories" },
                    ...choice(evenings),
                  ]}
                />
              </div>
            )}
            <Link href="/admin" className="inline-flex min-h-11 items-center font-bold underline">
              {text.seeEvenings}
            </Link>
          </div>
        )}
      </AdminShell>
    );
  }

  const tiles = storyBoardTiles(story, evening, { visual: visuel, finalId: finale });
  const opened = tiles.find((t) => t.ready && t.id === visuel);
  const key = `${evening.competition} ${evening.day}`;
  // An evening older than the list is still the one on screen.
  const listedHere = evenings.some(
    (e) => e.competition === evening.competition && e.day === evening.day,
  );
  const options = choice(
    listedHere
      ? evenings
      : [
          ...evenings,
          {
            ...evening,
            label: text.eveningOption(
              story.competitionName,
              eveningDates(story.finals).first,
              "other",
            ),
          },
        ].sort((a, b) => a.day.localeCompare(b.day)),
  );

  return (
    <AdminShell
      title={opened ? opened.name : text.title}
      back={opened ? { href: storiesHref(evening), label: text.title } : back}
      section="results"
    >
      {!opened && <NavSelect label={text.evening} value={key} options={options} />}
      {/* Keyed by the evening: the images drawn stay from the list to one of them and back. */}
      <StoryBoard key={key} tiles={tiles} open={visuel} locked={nothingLocked(story)} />
    </AdminShell>
  );
}
