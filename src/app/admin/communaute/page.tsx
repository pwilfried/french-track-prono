import type { Announcement, Poll } from "@/domain/community";
import { listPollResults } from "@/application/community";
import { UseCaseError } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { pollResults } from "@/domain/community";
import { createSupabaseCommunityRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { removeCommunityItemAction } from "./actions";
import { AnnouncementForm, PollForm } from "./community-forms";

const text = messages.adminCommunity;
const box = "flex flex-col gap-3 rounded-card border border-border bg-card p-3";
const heading = "text-xs font-bold uppercase tracking-wider text-muted-foreground";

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
                      <span className="shrink-0 font-mono tabular-nums">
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

/** The announcements and polls of the community block (#673): publish, follow, remove. */
export default async function AdminCommunityPage() {
  const { client } = await adminOnly();
  const community = createSupabaseCommunityRepository(client);
  let online: { announcements: Announcement[]; open: Poll[]; closed: Poll[] } | "error";
  try {
    const [announcements, polls] = await Promise.all([
      community.announcements(),
      listPollResults({ community }).execute(),
    ]);
    online = { announcements, ...polls };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    online = "error";
  }

  return (
    <AdminShell title={text.title} section="community">
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      <section aria-labelledby="announcement-form" className={box}>
        <h2 id="announcement-form" className={heading}>
          {text.announcementTitle}
        </h2>
        <AnnouncementForm />
      </section>
      <section aria-labelledby="poll-form" className={box}>
        <h2 id="poll-form" className={heading}>
          {text.pollTitle}
        </h2>
        <PollForm />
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
        ) : online.announcements.length + online.open.length + online.closed.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.none}</p>
        ) : (
          <>
            {online.open.length > 0 && <PollList title={text.openPolls} polls={online.open} />}
            {online.announcements.length > 0 && (
              <>
                <h3 className={heading}>{text.announcementsList}</h3>
                <ul className="flex flex-col gap-2">
                  {online.announcements.map((announcement) => (
                    <li
                      key={announcement.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2"
                    >
                      <span className="min-w-0 break-words text-sm">
                        <strong className="block">{announcement.title}</strong>
                        {messages.community.announcement.label[announcement.kind]}
                      </span>
                      <RemoveButton
                        id={announcement.id}
                        type="announcement"
                        title={announcement.title}
                      />
                    </li>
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
