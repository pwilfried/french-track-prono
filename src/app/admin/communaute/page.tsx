import type { AdminAnnouncement, Poll } from "@/domain/community";
import { getPushAudience } from "@/application/admin-push";
import { listAnnouncements, listPollResults } from "@/application/community";
import { listPodcastProposals, type ProposedEpisode } from "@/application/podcast-episodes";
import { UseCaseError } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { openRate, pollResults } from "@/domain/community";
import { utcToParis } from "@/domain/competition";
import {
  createSupabaseAdminPushRepository,
  createSupabaseCommunityRepository,
  createSupabasePodcastProposalRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { dismissEpisodeAction, publishEpisodeAction, removeCommunityItemAction } from "./actions";
import { CommunityTabs } from "./community-tabs";
import { AnnouncementForm, PodcastFeedForm, PollForm } from "./community-forms";

const text = messages.adminCommunity;
const box = "flex flex-col gap-3 rounded-card border border-border bg-card p-3";
const heading = "text-sm font-boldr text-muted-foreground";

function RemoveButton({
  id,
  type,
  title,
}: {
  id: string;
  type: "poll" | "announcement";
  title: string;
}) {
  return (
    <form action={removeCommunityItemAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="type" value={type} />
      <SubmitButton
        pendingLabel={text.removing}
        variant="outline"
        className="w-auto"
        ariaLabel={text.removeLabel(title)}
      >
        {text.remove}
      </SubmitButton>
    </form>
  );
}

/** One poll of the list: the share of each answer, as bars (readable aloud at the podcast). */
function PollList({ title, polls }: { title: string; polls: Poll[] }) {
  return (
    <>
      <h3 className={heading}>{title}</h3>
      <ul className="flex flex-col gap-2">
        {polls.map((poll) => {
          const { total, answers } = pollResults(poll.votes ?? poll.options.map(() => 0));
          return (
            <li key={poll.id} className="flex flex-col gap-2 rounded-xl bg-muted/60 px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-words text-sm">
                  <strong className="block">{poll.question}</strong>
                  {text.pollSummary(total)} · {messages.community.poll.closesAt(poll.closesAt)}
                </span>
                <RemoveButton id={poll.id} type="poll" title={poll.question} />
              </div>
              <ul className="flex flex-col gap-1">
                {poll.options.map((option, i) => (
                  <li
                    key={option}
                    aria-label={text.pollResult(option, answers[i].percent, answers[i].votes)}
                    className="relative overflow-hidden rounded-lg border border-border px-3 py-1 text-sm"
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 bg-foreground/10"
                      style={{ width: `${answers[i].percent}%` }}
                    />
                    <span className="relative flex items-center justify-between gap-3">
                      <span className="min-w-0 break-words">{option}</span>
                      <span className="shrink-0 font-game tabular-nums tabular-nums">
                        {messages.community.poll.percent(answers[i].percent)} · {answers[i].votes}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const dateFr = (iso: string) =>
  utcToParis(iso).replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/, "$3/$2 à $4 h $5");

/** An announcement of the list: scheduled (when, notification, removal) or online (counters). */
function AnnouncementRow({
  announcement,
  scheduled,
}: {
  announcement: AdminAnnouncement;
  scheduled: boolean;
}) {
  const removal = announcement.removeAt
    ? text.removedAt(dateFr(announcement.removeAt))
    : text.removedByHand;
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2">
      <span className="min-w-0 break-words text-sm">
        <strong className="block">{announcement.title}</strong>
        {messages.community.announcement.label[announcement.kind]}
        <span className="block text-muted-foreground">
          {scheduled
            ? `${text.scheduledFor(dateFr(announcement.publishedAt), announcement.notify)}, ${removal}`
            : `${text.stats(announcement.views, announcement.clicks, openRate(announcement))}, ${removal}`}
        </span>
      </span>
      <RemoveButton id={announcement.id} type="announcement" title={announcement.title} />
    </li>
  );
}

/** A new podcast episode, ready to publish in one tap (#1329): gold border, never tied to a race. */
function EpisodeCard({ episode }: { episode: ProposedEpisode }) {
  const t = text.podcast;
  return (
    <li className="flex flex-col gap-2 rounded-card border-2 border-game-gold-stroke bg-card p-3">
      <span className="w-fit rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-extrabold text-gold-ink">
        {t.newEpisode}
      </span>
      <strong className="break-words text-sm">{episode.title}</strong>
      <p className="text-sm text-muted-foreground">{t.ready}</p>
      <div className="flex flex-wrap items-center gap-2">
        <form action={publishEpisodeAction}>
          <input type="hidden" name="id" value={episode.id} />
          <SubmitButton
            pendingLabel={text.publishing}
            className="w-auto"
            ariaLabel={t.publishLabel(episode.title)}
          >
            {text.submitLabel.now}
          </SubmitButton>
        </form>
        <a
          href={`/admin/communaute?episode=${episode.id}`}
          aria-label={t.editLabel(episode.title)}
          className="inline-flex min-h-11 items-center rounded-xl border-2 border-border px-4 text-sm font-semibold"
        >
          {t.edit}
        </a>
        <form action={dismissEpisodeAction}>
          <input type="hidden" name="id" value={episode.id} />
          <SubmitButton
            pendingLabel={t.dismissing}
            variant="outline"
            className="w-auto"
            ariaLabel={t.dismissLabel(episode.title)}
          >
            {t.dismiss}
          </SubmitButton>
        </form>
      </div>
    </li>
  );
}

/** The announcements and polls of the community block (#673): publish, follow, remove. */
export default async function AdminCommunityPage({
  searchParams,
}: {
  searchParams: Promise<{ episode?: string }>;
}) {
  const { client } = await adminOnly();
  const community = createSupabaseCommunityRepository(client);
  const proposals = createSupabasePodcastProposalRepository(client);
  const podcast = await listPodcastProposals({ proposals })
    .execute()
    .catch((error: unknown) => {
      if (!(error instanceof UseCaseError)) throw error;
      return null;
    });
  // Players with FrenchTrack on: the people a « Prévenir les joueurs » reaches (null if unreadable).
  const reached = await getPushAudience({ push: createSupabaseAdminPushRepository(client) })
    .execute({ kind: "all" })
    .then((audience) => audience.reached)
    .catch((error: unknown) => {
      if (!(error instanceof UseCaseError)) throw error;
      return null;
    });
  const { episode: episodeId } = await searchParams;
  const editing = podcast?.pending.find((e) => e.id === episodeId);
  let online:
    | {
        scheduled: AdminAnnouncement[];
        announcements: AdminAnnouncement[];
        open: Poll[];
        closed: Poll[];
      }
    | "error";
  try {
    const [lists, polls] = await Promise.all([
      listAnnouncements({ community }).execute(),
      listPollResults({ community }).execute(),
    ]);
    online = { scheduled: lists.scheduled, announcements: lists.online, ...polls };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    online = "error";
  }

  return (
    <AdminShell title={text.title} section="community">
      <CommunityTabs selected="announcements" />
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      {podcast && podcast.pending.length > 0 && (
        <section aria-labelledby="podcast-ready" className={box}>
          <h2 id="podcast-ready" className={heading}>
            {text.podcast.readyTitle}
          </h2>
          <ul className="flex flex-col gap-2">
            {podcast.pending.map((episode) => (
              <EpisodeCard key={episode.id} episode={episode} />
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="announcement-form" className={box}>
        <h2 id="announcement-form" className={heading}>
          {editing ? text.podcast.editTitle : text.announcementTitle}
        </h2>
        <AnnouncementForm key={editing?.id ?? "new"} initial={editing} reached={reached} />
      </section>
      <section aria-labelledby="poll-form" className={box}>
        <h2 id="poll-form" className={heading}>
          {text.pollTitle}
        </h2>
        <PollForm />
      </section>
      <section aria-labelledby="podcast-feed" className={box}>
        <h2 id="podcast-feed" className={heading}>
          {text.podcast.feedTitle}
        </h2>
        <PodcastFeedForm feedUrl={podcast?.feedUrl ?? null} />
      </section>
      <section aria-labelledby="online" className={box}>
        <h2 id="online" className={heading}>
          {text.listTitle}
        </h2>
        {online === "error" ? (
          <ErrorNotice
            retryHref="/admin/communaute"
            message={messages.errors.COMMUNITY_UNAVAILABLE}
          />
        ) : online.scheduled.length +
            online.announcements.length +
            online.open.length +
            online.closed.length ===
          0 ? (
          <p className="text-sm text-muted-foreground">{text.none}</p>
        ) : (
          <>
            {online.open.length > 0 && <PollList title={text.openPolls} polls={online.open} />}
            {online.scheduled.length > 0 && (
              <>
                <h3 className={heading}>{text.scheduledList}</h3>
                <ul className="flex flex-col gap-2">
                  {online.scheduled.map((announcement) => (
                    <AnnouncementRow key={announcement.id} announcement={announcement} scheduled />
                  ))}
                </ul>
              </>
            )}
            {online.announcements.length > 0 && (
              <>
                <h3 className={heading}>{text.onlineList}</h3>
                <ul className="flex flex-col gap-2">
                  {online.announcements.map((announcement) => (
                    <AnnouncementRow
                      key={announcement.id}
                      announcement={announcement}
                      scheduled={false}
                    />
                  ))}
                </ul>
              </>
            )}
            {online.closed.length > 0 && (
              <PollList title={text.closedPolls} polls={online.closed} />
            )}
          </>
        )}
      </section>
    </AdminShell>
  );
}
