"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import {
  lineGender,
  MAX_MEETING_NAME,
  MAX_PASTE_CHARS,
  MEETING_KINDS,
  RACE_LEVELS,
  type MeetingLine,
  type MeetingKind,
  type RaceLevel,
} from "@/domain/race-history";
import { sexToTell } from "@/domain/same-athlete";

import {
  CreateAllUnknown,
  CreateOne,
  NearMatchCard,
  NearMatchLinked,
  pendingNearIndexes,
} from "../unknown-athletes";
import { previewMeetingAction, saveMeetingAction } from "./actions";

const text = messages.adminRaces;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";
const SOURCES = ["pdf", "html", "text"] as const;
type Source = (typeof SOURCES)[number];

export type MeetingDefaults = {
  meetingId: string | null;
  name: string;
  heldOn: string;
  level: RaceLevel;
  kind: MeetingKind;
};

/**
 * Drop a meeting of the past (#1264): its name, day and level, then the timing PDF, the saved
 * results page or a pasted text; read the report (linked, unknown, duplicates), link an unknown
 * name by hand or leave it out, then save. The file is sent again on saving: nothing of the report
 * is trusted by the server.
 */
export function MeetingImport({ defaults }: { defaults: MeetingDefaults }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [source, setSource] = useState<Source>("pdf");
  const [lines, setLines] = useState<MeetingLine[] | null>(null);
  const [links, setLinks] = useState<Record<number, string>>({});
  const [creates, setCreates] = useState<number[]>([]);
  const [nearLinks, setNearLinks] = useState<number[]>([]);
  const [notNear, setNotNear] = useState<number[]>([]);
  const [takeRecords, setTakeRecords] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [reading, startRead] = useTransition();
  const [saving, startSave] = useTransition();

  const reset = () => {
    setLines(null);
    setLinks({});
    setCreates([]);
    setNearLinks([]);
    setNotNear([]);
  };
  const read = () =>
    startRead(async () => {
      if (!form.current) return;
      const outcome = await previewMeetingAction(new FormData(form.current));
      if ("error" in outcome) {
        setError(outcome.error);
        reset();
        return;
      }
      setError(null);
      setLines(outcome.lines);
      setLinks({});
      setCreates([]);
      setNearLinks([]);
      setNotNear([]);
    });
  const save = () =>
    startSave(async () => {
      if (!form.current) return;
      const data = new FormData(form.current);
      data.set("links", JSON.stringify(links));
      data.set("creates", JSON.stringify(creates));
      data.set("nearLinks", JSON.stringify(nearLinks));
      data.set("takeRecords", takeRecords ? "1" : "0");
      const outcome = await saveMeetingAction(data);
      if ("error" in outcome) {
        setError(outcome.error);
        return;
      }
      const made = outcome.created > 0 ? `&crees=${outcome.created}` : "";
      router.push(`/admin/meetings/${outcome.meetingId}?enregistre=1${made}`);
    });

  const pending = pendingNearIndexes(lines ?? [], nearLinks, notNear);
  const known = (lines ?? []).filter((l, i) => l.status === "linked" || nearLinks.includes(i));
  const stillUnknown = (lines ?? []).filter(
    (l, i) =>
      l.status !== "linked" &&
      !nearLinks.includes(i) &&
      !creates.includes(i) &&
      !pending.includes(i),
  );
  const duplicates = (lines ?? []).filter((l) => l.lines > 1).length;
  const withRecords = (lines ?? []).filter((l) => l.pb || l.sb).length;
  const tiles = [
    { n: known.length, label: text.tileKnown(known.length), tone: "" },
    {
      n: stillUnknown.length,
      label: text.tileUnknown(stillUnknown.length),
      tone: "text-accent-text",
    },
    { n: pending.length, label: text.tileCheck, tone: "text-[var(--game-gold-text)]" },
  ];

  return (
    <form
      ref={form}
      onSubmit={(e) => e.preventDefault()}
      onChange={reset}
      className="flex flex-col gap-3"
    >
      {defaults.meetingId && <input type="hidden" name="meetingId" value={defaults.meetingId} />}
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text.name}
        <input
          name="name"
          required
          maxLength={MAX_MEETING_NAME}
          defaultValue={defaults.name}
          className={field}
        />
      </label>
      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          {text.date}
          <input
            type="date"
            name="heldOn"
            required
            defaultValue={defaults.heldOn}
            className={field}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          {text.kindLabel}
          <select name="kind" defaultValue={defaults.kind} className={field}>
            {MEETING_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {text.kinds[kind]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text.levelLabel}
        <select name="level" defaultValue={defaults.level} className={field}>
          {RACE_LEVELS.map((level) => (
            <option key={level} value={level}>
              {text.levels[level]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text.sourceLabel}
        <select
          name="source"
          value={source}
          onChange={(e) => setSource(e.target.value as Source)}
          className={field}
        >
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {text.sources[s]}
            </option>
          ))}
        </select>
      </label>
      {source === "text" ? (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {text.paste}
          <textarea
            name="text"
            rows={6}
            maxLength={MAX_PASTE_CHARS}
            spellCheck={false}
            placeholder={text.pastePlaceholder}
            className="rounded-xl border-2 border-border bg-background p-3 text-sm"
          />
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {text.file}
          <input
            key={source}
            type="file"
            name="file"
            accept={source === "pdf" ? "application/pdf,.pdf" : "text/html,.html,.htm"}
            className="min-h-11 text-sm"
          />
          <span className="font-normal text-muted-foreground">{text.fileHint}</span>
        </label>
      )}
      <button
        type="button"
        onClick={read}
        disabled={reading || saving}
        className={buttonVariants({ variant: "outline" })}
      >
        {reading ? text.previewing : text.preview}
      </button>
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[error]}
        </p>
      )}

      {lines && (
        <>
          <ul aria-label={text.summaryTitle} className="grid grid-cols-3 gap-2">
            {tiles.map((tile) => (
              <li
                key={tile.label}
                className="flex flex-col gap-0.5 rounded-xl bg-muted px-3 py-2.5"
              >
                <span className={`font-mono text-2xl font-bold leading-none ${tile.tone}`}>
                  {tile.n}
                </span>{" "}
                <span className="text-sm text-muted-foreground">{tile.label}</span>
              </li>
            ))}
          </ul>
          {duplicates > 0 && (
            <p className="text-sm text-muted-foreground">{text.duplicates(duplicates)}</p>
          )}
          {withRecords > 0 && (
            <label className="flex items-start gap-3 rounded-card border border-border p-3 text-sm">
              <input
                type="checkbox"
                checked={takeRecords}
                onChange={(e) => {
                  e.stopPropagation();
                  setTakeRecords(e.target.checked);
                }}
                className="mt-0.5 size-6 shrink-0"
              />
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">{text.takeRecords}</span>
                <span className="text-muted-foreground">{text.takeRecordsHint(withRecords)}</span>
              </span>
            </label>
          )}
          <CreateAllUnknown
            lines={lines}
            selected={creates}
            onChange={setCreates}
            disabled={saving || reading}
            held={pending}
          />
          <ol aria-label={text.report} className="flex flex-col gap-2">
            {lines.map((line, i) => (
              <li key={i} className="flex flex-col gap-1.5 rounded-card border border-border p-3">
                <span className="min-w-0 break-words font-semibold">{line.name}</span>
                <span className="text-sm text-muted-foreground">
                  {line.events.join(", ") || text.noEvent}
                  {line.lines > 1 && ` · ${text.duplicate(line.lines)}`}
                </span>
                {line.status === "linked" ? (
                  <span className="text-sm text-success-text">
                    {text.linkedTo(line.athlete.name)}
                  </span>
                ) : nearLinks.includes(i) ? (
                  <NearMatchLinked
                    line={line}
                    onUndo={() => setNearLinks(nearLinks.filter((n) => n !== i))}
                    disabled={saving || reading}
                  />
                ) : pendingNearIndexes([line], [], notNear.includes(i) ? [0] : []).length > 0 ? (
                  <NearMatchCard
                    line={line}
                    onYes={() => setNearLinks([...nearLinks, i])}
                    onNo={() => setNotNear([...notNear, i])}
                    disabled={saving || reading}
                  />
                ) : creates.includes(i) ? (
                  <CreateOne line={line} index={i} selected={creates} onChange={setCreates} />
                ) : (
                  <>
                    <CreateOne
                      line={line}
                      index={i}
                      selected={creates}
                      onChange={setCreates}
                      disabled={saving || reading}
                    />
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="font-semibold text-accent-text">
                        {text.unknown} · {text.linkTo(line.name)}
                      </span>
                      <select
                        value={links[i] ?? ""}
                        onChange={(e) => {
                          e.stopPropagation();
                          setLinks({ ...links, [i]: e.target.value });
                        }}
                        className={field}
                      >
                        <option value="">{text.ignore}</option>
                        {line.suggestions.map((a) => (
                          <option key={a.athleteId} value={a.athleteId}>
                            {messages.withSex(
                              `${a.name} · ${a.countryCode}`,
                              sexToTell(a, lineGender(line), line.suggestions),
                            )}
                            {a.birthDate ? ` · ${a.birthDate}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={save}
            disabled={saving || reading}
            className={buttonVariants()}
          >
            {saving ? text.saving : text.save}
          </button>
        </>
      )}
    </form>
  );
}
