"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { Bell } from "@/components/game/icons";
import { buttonVariants } from "@/components/ui/button";
import {
  PUSH_DELAY_SECONDS,
  PUSH_DESTINATIONS,
  PUSH_MESSAGE_MAX,
  PUSH_TITLE_MAX,
  type PushAudience,
  type PushTargetChoice,
} from "@/domain/admin-push";
import { segmentedTrack, segmentSurface } from "@/components/ui/view-tabs";
import { cn } from "@/lib/utils";

import {
  cancelPushAction,
  pushAudienceAction,
  schedulePushAction,
  sendPushNowAction,
} from "./actions";

const text = messages.adminPush;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base";
const label = "flex flex-col gap-1 text-sm font-semibold";
const KINDS = ["all", "league", "competition"] as const;

type Pending = { id: string; endsAt: number };

/** The form of a free push: text, target with its player count, preview, test, cancellable send. */
export function PushComposer({
  remaining,
  lastAnnouncement,
  leagues,
  competitions,
}: {
  remaining: number;
  lastAnnouncement: { title: string; message: string; link: string } | null;
  leagues: PushTargetChoice[];
  competitions: PushTargetChoice[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState<string>("/communaute");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("all");
  const [targetId, setTargetId] = useState("");
  const [audience, setAudience] = useState<PushAudience | "loading">("loading");
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [seconds, setSeconds] = useState(PUSH_DELAY_SECONDS);
  const [busy, startTransition] = useTransition();

  const choices = kind === "league" ? leagues : competitions;
  const targetReady = kind === "all" || targetId !== "";

  // The number of players touched, as soon as the target is known.
  useEffect(() => {
    let current = true;
    if (!targetReady) return;
    pushAudienceAction(kind, targetId).then((result) => {
      if (current && result.ok) setAudience(result.audience);
    });
    return () => {
      current = false;
    };
  }, [kind, targetId, targetReady]);

  // The 10 second countdown, then the send is gone: refresh the history.
  useEffect(() => {
    if (!pending) return;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((pending.endsAt - Date.now()) / 1000));
      setSeconds(left);
      if (left === 0) {
        setPending(null);
        setNotice({ text: text.sent });
        router.refresh();
      }
    }, 250);
    return () => clearInterval(tick);
  }, [pending, router]);

  const reached = audience === "loading" || !targetReady ? 0 : audience.reached;
  const filled = title.trim() !== "" && message.trim() !== "";
  const canSend = filled && targetReady && remaining > 0 && reached > 0 && !pending && !busy;

  const outcome = (error: string | undefined) =>
    setNotice({ error: true, text: messages.errors[error as keyof typeof messages.errors] });

  const send = (test: boolean) =>
    startTransition(async () => {
      setNotice(null);
      const result = await schedulePushAction({ title, message, link, kind, targetId, test });
      if (!result.ok) return outcome(result.error);
      if (test) return setNotice({ text: text.tested });
      setSeconds(PUSH_DELAY_SECONDS);
      setPending({ id: result.id, endsAt: Date.now() + PUSH_DELAY_SECONDS * 1000 });
    });

  const stop = (now: boolean) =>
    startTransition(async () => {
      if (!pending) return;
      const result = await (now ? sendPushNowAction(pending.id) : cancelPushAction(pending.id));
      if (!result.ok) {
        setPending(null);
        return outcome(result.error);
      }
      if (now) return setPending({ id: pending.id, endsAt: Date.now() + 1500 });
      setPending(null);
      setNotice({ text: text.cancelled });
      router.refresh();
    });

  return (
    <section className="flex flex-col gap-4 rounded-card border border-border bg-card p-3">
      <button
        type="button"
        disabled={!lastAnnouncement}
        onClick={() => {
          if (!lastAnnouncement) return;
          setTitle(lastAnnouncement.title);
          setMessage(lastAnnouncement.message);
          setLink(
            (PUSH_DESTINATIONS as readonly string[]).includes(lastAnnouncement.link)
              ? lastAnnouncement.link
              : "/communaute",
          );
        }}
        className={cn(buttonVariants({ variant: "muted" }), "w-full")}
      >
        {lastAnnouncement ? text.reuse : text.noAnnouncement}
      </button>

      <label className={label}>
        {text.titleLabel}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={PUSH_TITLE_MAX}
          autoComplete="off"
          className={field}
        />
        <span className="font-game text-xs tabular-nums text-muted-foreground">
          {text.count([...title].length, PUSH_TITLE_MAX)}
        </span>
      </label>
      <label className={label}>
        {text.messageLabel}
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={PUSH_MESSAGE_MAX}
          rows={3}
          className={cn(field, "py-2")}
        />
        <span className="font-game text-xs tabular-nums text-muted-foreground">
          {text.count([...message].length, PUSH_MESSAGE_MAX)}
        </span>
      </label>
      <label className={label}>
        {text.destinationLabel}
        <select value={link} onChange={(e) => setLink(e.target.value)} className={field}>
          {PUSH_DESTINATIONS.map((path) => (
            <option key={path} value={path}>
              {text.destinations[path]}
            </option>
          ))}
        </select>
      </label>

      <div role="group" aria-label={text.targetLabel} className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{text.targetLabel}</span>
        <div className={cn(segmentedTrack, "grid-cols-3")}>
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setTargetId("");
                setAudience("loading");
              }}
              className={cn(segmentSurface(kind === k), "min-h-11 px-1 text-sm font-bold")}
            >
              {text.targets[k]}
            </button>
          ))}
        </div>
        {kind !== "all" && (
          <select
            aria-label={kind === "league" ? text.pickLeague : text.pickCompetition}
            value={targetId}
            onChange={(e) => {
              setTargetId(e.target.value);
              setAudience("loading");
            }}
            className={field}
          >
            <option value="">{kind === "league" ? text.pickLeague : text.pickCompetition}</option>
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.name}
              </option>
            ))}
          </select>
        )}
        <p role="status" className="text-sm font-semibold">
          {!targetReady
            ? ""
            : audience === "loading"
              ? text.audienceLoading
              : text.audience(audience.reached, audience.muted)}
        </p>
      </div>

      <figure
        aria-label={text.previewTitle}
        className="game-night-tokens flex flex-col gap-2 rounded-xl bg-game-night p-3 text-game-ink"
      >
        <figcaption className="text-sm font-bold text-game-ink-soft">
          {text.previewTitle}
        </figcaption>
        <div className="flex gap-3 rounded-2xl bg-game-card p-3">
          <Bell className="mt-1 size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="flex justify-between gap-2 text-xs text-game-ink-soft">
              <span>{text.previewApp}</span>
              <span>{text.previewNow}</span>
            </p>
            {filled ? (
              <>
                <p className="break-words text-sm font-bold">{title}</p>
                <p className="break-words text-sm">{message}</p>
              </>
            ) : (
              <p className="text-sm text-game-ink-soft">{text.previewEmpty}</p>
            )}
          </div>
        </div>
      </figure>

      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          className={cn(
            "text-sm font-semibold",
            notice.error ? "text-accent-text" : "text-success-text",
          )}
        >
          {notice.text}
        </p>
      )}

      {pending ? (
        <div role="status" className="flex flex-col gap-2 rounded-xl border-2 border-border p-3">
          <p className="text-sm font-semibold">{text.countdown(seconds)}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => stop(false)}
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            {text.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => stop(true)}
            className={cn(buttonVariants(), "w-full")}
          >
            {text.sendNow}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={!filled || busy}
            onClick={() => send(true)}
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            {busy ? text.testing : text.test}
          </button>
          <button
            type="button"
            disabled={!canSend}
            onClick={() => send(false)}
            className={cn(buttonVariants(), "w-full")}
          >
            {busy ? text.sending : text.send(reached)}
          </button>
          {targetReady && audience !== "loading" && reached === 0 && (
            <p className="text-sm text-muted-foreground">{text.noOne}</p>
          )}
        </div>
      )}
    </section>
  );
}
