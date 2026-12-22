"use client";

import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { AnnouncementCard } from "@/components/community/announcement-card";
import { SubmitButton } from "@/components/account/submit-button";
import {
  ANNOUNCEMENT_KINDS,
  ANNOUNCEMENT_LINK_MAX,
  ANNOUNCEMENT_SUBTITLE_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  isAnnouncementLink,
  linkDomain,
  type AnnouncementKind,
  POLL_OPTION_MAX,
  POLL_OPTIONS_MAX,
  POLL_QUESTION_MAX,
} from "@/domain/community";
import { FEED_URL_MAX } from "@/domain/podcast";

import {
  createPollAction,
  publishAnnouncementAction,
  setPodcastFeedAction,
  type CommunityFormState,
} from "./actions";

const text = messages.adminCommunity;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base";
const previewHeading = "text-sm font-bold text-muted-foreground";
const label = "flex flex-col gap-1 text-sm font-semibold";

function Outcome({ state, done }: { state: CommunityFormState; done: string }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm font-semibold text-accent-text">
        {messages.errors[state.error]}
      </p>
    );
  }
  return state.done ? (
    <p role="status" className="text-sm font-semibold text-success-text">
      {done}
    </p>
  ) : null;
}

const chip =
  "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border-2 border-border px-3 text-center text-sm font-semibold has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:focus-visible]:outline-2";

function Chips({
  name,
  value,
  onChange,
  options,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((option) => (
        <label key={option.value} className={chip}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

const counter = (used: number, max: number) => (
  <span className={used > max ? "text-accent-text" : "text-muted-foreground"}>
    {used}/{max}
  </span>
);

/**
 * An announcement (#673, #1328): a kind, a title and subtitle with their counters, a link checked
 * as it is typed, a live preview of the home card, when to publish and when to remove.
 */
export function AnnouncementForm({
  initial,
  reached = null,
}: {
  /** Players with FrenchTrack on, shown next to « Prévenir les joueurs » (null: unknown). */
  reached?: number | null;
  /** An episode proposed from the podcast feed (#1329), « Modifier »: the form comes filled. */
  initial?: { id: string; title: string; subtitle: string | null; link: string };
}) {
  const [state, action] = useActionState<CommunityFormState, FormData>(
    publishAnnouncementAction,
    {},
  );
  const [kind, setKind] = useState<AnnouncementKind>("episode");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? "");
  const [link, setLink] = useState(initial?.link ?? "");
  const [publish, setPublish] = useState("now");
  const [remove, setRemove] = useState("days7");

  const trimmedLink = link.trim();
  const linkOk = trimmedLink === "" || isAnnouncementLink(trimmedLink);
  const domain = linkDomain(trimmedLink);
  const missing =
    title.trim() === ""
      ? text.missingTitle
      : !linkOk || (kind === "episode" && trimmedLink === "")
        ? text.fixLink
        : null;
  const submitLabel = missing ?? text.submitLabel[publish as keyof typeof text.submitLabel];

  return (
    <form action={action} className="flex flex-col gap-3">
      {initial && <input type="hidden" name="proposal" value={initial.id} />}
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-semibold">{text.kind}</legend>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
          {ANNOUNCEMENT_KINDS.map((k) => (
            <label key={k} className={chip}>
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="sr-only"
              />
              {messages.community.announcement.label[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>
        <span className="flex justify-between gap-2">
          {text.titleLabel}
          {counter(title.length, ANNOUNCEMENT_TITLE_MAX)}
        </span>
        <input
          name="title"
          required
          maxLength={ANNOUNCEMENT_TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={field}
        />
      </label>
      <label className={label}>
        <span className="flex justify-between gap-2">
          {text.subtitleLabel}
          {counter(subtitle.length, ANNOUNCEMENT_SUBTITLE_MAX)}
        </span>
        <input
          name="subtitle"
          maxLength={ANNOUNCEMENT_SUBTITLE_MAX}
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          className={field}
        />
      </label>
      <label className={label}>
        {text.linkLabel}
        <input
          name="link"
          inputMode="url"
          maxLength={ANNOUNCEMENT_LINK_MAX}
          autoComplete="off"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          aria-invalid={!linkOk}
          aria-describedby="announcement-link-note"
          className={field}
        />
        <span
          id="announcement-link-note"
          role={linkOk ? undefined : "alert"}
          className={`text-sm font-normal ${linkOk ? "text-muted-foreground" : "text-accent-text"}`}
        >
          {!linkOk ? text.linkRefused : domain ? text.linkDomain(domain) : text.linkNoDomain}
        </span>
      </label>

      <section aria-label={text.previewTitle} className="flex flex-col gap-1">
        <h3 className={previewHeading}>{text.previewTitle}</h3>
        <AnnouncementCard
          announcement={{
            id: "preview",
            kind,
            title: title.trim() || text.previewTitlePlaceholder,
            subtitle: subtitle.trim() || null,
            link: linkOk && trimmedLink ? trimmedLink : null,
            publishedAt: new Date(0).toISOString(),
          }}
        />
      </section>

      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-semibold">{text.publishWhen}</legend>
        <Chips
          name="publish"
          value={publish}
          onChange={setPublish}
          options={[
            { value: "now", label: text.publishNow },
            { value: "tonight", label: text.publishTonight },
            { value: "tomorrow", label: text.publishTomorrow },
            { value: "custom", label: text.publishCustom },
          ]}
        />
        {publish === "custom" && (
          <label className={label}>
            {text.publishAtLabel}
            <input type="datetime-local" name="publishAt" required className={field} />
          </label>
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-semibold">{text.removeWhen}</legend>
        <Chips
          name="remove"
          value={remove}
          onChange={setRemove}
          options={[
            { value: "days3", label: text.removeDays3 },
            { value: "days7", label: text.removeDays7 },
            { value: "manual", label: text.removeManual },
          ]}
        />
      </fieldset>
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input type="checkbox" name="notify" className="mt-1 size-5 shrink-0" />
        <span>
          <span className="block font-semibold">
            {text.notify}
            {reached !== null && ` (${text.notifyReach(reached)})`}
          </span>
          <span className="block text-muted-foreground">{text.notifyHint}</span>
        </span>
      </label>
      <SubmitButton pendingLabel={text.publishing} disabled={missing !== null}>
        {submitLabel}
      </SubmitButton>
      <Outcome state={state} done={text.published} />
    </form>
  );
}

/** A poll: a question, 2 to 4 answers, a closing time in Paris time (#673). */
export function PollForm() {
  const [state, action] = useActionState<CommunityFormState, FormData>(createPollAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className={label}>
        {text.question}
        <input name="question" required maxLength={POLL_QUESTION_MAX} className={field} />
      </label>
      {Array.from({ length: POLL_OPTIONS_MAX }, (_o, i) => (
        <label key={i} className={label}>
          {text.option(i + 1)}
          <input
            name={`option${i}`}
            required={i < 2}
            maxLength={POLL_OPTION_MAX}
            className={field}
          />
        </label>
      ))}
      <label className={label}>
        {text.closesAt}
        <input type="datetime-local" name="closesAt" required className={field} />
      </label>
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input type="checkbox" name="notify" className="mt-1 size-5 shrink-0" />
        <span>
          <span className="block font-semibold">{text.notify}</span>
          <span className="block text-muted-foreground">{text.notifyHint}</span>
        </span>
      </label>
      <SubmitButton pendingLabel={text.creating}>{text.create}</SubmitButton>
      <Outcome state={state} done={text.created} />
    </form>
  );
}

/** The address of the podcast feed, read by the scheduled task (#1329). */
export function PodcastFeedForm({ feedUrl }: { feedUrl: string | null }) {
  const [state, action] = useActionState<CommunityFormState, FormData>(setPodcastFeedAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className={label}>
        {text.podcast.feedLabel}
        <input
          name="url"
          type="url"
          inputMode="url"
          maxLength={FEED_URL_MAX}
          defaultValue={feedUrl ?? ""}
          autoComplete="off"
          className={field}
        />
        <span className="font-normal text-muted-foreground">{text.podcast.feedHint}</span>
      </label>
      <SubmitButton pendingLabel={text.podcast.saving} variant="outline">
        {text.podcast.save}
      </SubmitButton>
      <Outcome state={state} done={text.podcast.saved} />
    </form>
  );
}
