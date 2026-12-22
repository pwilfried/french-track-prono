"use server";

import { revalidatePath } from "next/cache";

import {
  createPoll,
  publishAnnouncement,
  removeAnnouncement,
  removePoll,
} from "@/application/community";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  publishProposedEpisode,
  setPodcastFeedUrl,
  settleProposedEpisode,
} from "@/application/podcast-episodes";
import { parisToUtc } from "@/domain/competition";
import {
  POLL_OPTIONS_MAX,
  REMOVE_PRESETS,
  publishInstant,
  removeInstant,
} from "@/domain/community";
import {
  createSupabaseCommunityRepository,
  createSupabasePodcastProposalRepository,
} from "@/infra";

import { formText } from "../../form-data";
import { adminOnly } from "../guard";

export type CommunityFormState = { error?: ErrorCode; done?: boolean };

function refresh() {
  revalidatePath("/admin/communaute");
  revalidatePath("/");
  revalidatePath("/communaute");
}

async function attempt(run: () => Promise<unknown>): Promise<CommunityFormState> {
  try {
    await run();
    refresh();
    return { done: true };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/** Publishes an announcement of FrenchTrack (#673). */
export async function publishAnnouncementAction(
  _: CommunityFormState,
  data: FormData,
): Promise<CommunityFormState> {
  const { client } = await adminOnly();
  const now = new Date();
  const when = formText(data, "publish");
  const away = formText(data, "remove");
  let publishAt = "invalid";
  try {
    if (when === "now") publishAt = "";
    else if (when === "tonight" || when === "tomorrow") publishAt = publishInstant(when, now) ?? "";
    else if (when === "custom") publishAt = parisToUtc(formText(data, "publishAt"));
  } catch {
    // A time that is not one stays "invalid" and is refused as an invalid announcement.
  }
  const removeAt = REMOVE_PRESETS.includes(away as never)
    ? (removeInstant(away as (typeof REMOVE_PRESETS)[number], publishAt || null, now) ?? "")
    : "invalid";
  const proposal = formText(data, "proposal");
  return attempt(async () => {
    await publishAnnouncement({ community: createSupabaseCommunityRepository(client) }).execute({
      kind: formText(data, "kind"),
      title: formText(data, "title"),
      subtitle: formText(data, "subtitle"),
      link: formText(data, "link"),
      notify: data.get("notify") === "on",
      publishAt,
      removeAt,
    });
    // An announcement written from « Modifier » settles the proposal it came from (#1329).
    if (proposal) {
      await settleProposedEpisode({
        proposals: createSupabasePodcastProposalRepository(client),
      }).execute({ id: proposal, outcome: "published" });
    }
  });
}

/** Creates a poll: a question, 2 to 4 answers, a closing time typed in Paris time (#673). */
export async function createPollAction(
  _: CommunityFormState,
  data: FormData,
): Promise<CommunityFormState> {
  const { client } = await adminOnly();
  const local = formText(data, "closesAt");
  let closesAt = "";
  try {
    if (local) closesAt = parisToUtc(local);
  } catch {
    // A time that is not one is refused below as an invalid poll.
  }
  return attempt(() =>
    createPoll({ community: createSupabaseCommunityRepository(client) }).execute({
      question: formText(data, "question"),
      options: Array.from({ length: POLL_OPTIONS_MAX }, (_o, i) => formText(data, `option${i}`)),
      closesAt,
      notify: data.get("notify") === "on",
    }),
  );
}

/** Removes an announcement or a poll: it disappears for everybody. */
export async function removeCommunityItemAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const community = createSupabaseCommunityRepository(client);
  const id = formText(data, "id");
  await attempt(() =>
    formText(data, "type") === "poll"
      ? removePoll({ community }).execute({ id })
      : removeAnnouncement({ community }).execute({ id }),
  );
}

/** « Publier » on a proposed episode: the announcement as proposed (#1329). */
export async function publishEpisodeAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  await attempt(() =>
    publishProposedEpisode({
      community: createSupabaseCommunityRepository(client),
      proposals: createSupabasePodcastProposalRepository(client),
    }).execute({ id: formText(data, "id"), notify: data.get("notify") === "on" }),
  );
}

/** « Ignorer » on a proposed episode: it does not come back (#1329). */
export async function dismissEpisodeAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  await attempt(() =>
    settleProposedEpisode({
      proposals: createSupabasePodcastProposalRepository(client),
    }).execute({ id: formText(data, "id"), outcome: "dismissed" }),
  );
}

/** The address of the podcast feed (#1329); empty clears it. */
export async function setPodcastFeedAction(
  _: CommunityFormState,
  data: FormData,
): Promise<CommunityFormState> {
  const { client } = await adminOnly();
  return attempt(() =>
    setPodcastFeedUrl({
      proposals: createSupabasePodcastProposalRepository(client),
    }).execute({ url: formText(data, "url") }),
  );
}
