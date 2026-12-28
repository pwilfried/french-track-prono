"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import { downloadFile, shareFiles } from "@/components/share/share-files";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";

const text = messages.adminStories;

export type NavOption = { value: string; label: string; href: string };

export type StoryBoardTile = {
  id: string;
  name: string;
  /** Its final, or the finals of the evening. */
  event: string;
  fileName: string;
} & (
  | {
      ready: true;
      /** The address of the image. */
      src: string;
      /** The page of the image opened. */
      href: string;
      /** The other finals it can be drawn for. */
      choice: { hint: string; value: string; options: NavOption[] } | null;
    }
  | { ready: false; title: string; why: string }
);

type ReadyTile = Extract<StoryBoardTile, { ready: true }>;

/** A choice that opens another address of the page. */
export function NavSelect({
  label,
  value,
  options,
}: {
  label: string;
  value: string;
  options: NavOption[];
}) {
  const router = useRouter();
  const id = useId();
  const [picked, setPicked] = useState({ from: value, value });
  // The address answers: its value wins again.
  const shown = picked.from === value ? picked.value : value;
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        value={shown}
        onChange={(e) => {
          setPicked({ from: value, value: e.target.value });
          const option = options.find((o) => o.value === e.target.value);
          if (option) router.replace(option.href, { scroll: false });
        }}
        className="mt-1 min-h-12 w-full rounded-xl border border-border bg-card px-3 font-semibold"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * The images as files, each drawn once: they are there before the tap on « Partager », which the
 * browser only allows just after it.
 */
function useImageFiles(tiles: ReadyTile[]) {
  const [files, setFiles] = useState<Record<string, File | "error">>({});
  const asked = useRef(new Set<string>());
  const load = useCallback(async (src: string, fileName: string) => {
    asked.current.add(src);
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`story image: ${response.status}`);
      const file = new File([await response.blob()], fileName, { type: "image/png" });
      setFiles((all) => ({ ...all, [src]: file }));
    } catch (error) {
      reportError(error, "story-image");
      setFiles((all) => ({ ...all, [src]: "error" }));
    }
  }, []);
  useEffect(() => {
    for (const { src, fileName } of tiles) {
      if (!asked.current.has(src)) void load(src, fileName);
    }
  }, [tiles, load]);
  const retry = (tile: ReadyTile) => {
    setFiles((all) => Object.fromEntries(Object.entries(all).filter(([src]) => src !== tile.src)));
    void load(tile.src, tile.fileName);
  };
  return { files, retry };
}

function Picture({ file, alt }: { file: File; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // A file already in the browser: nothing for next/image to optimise.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt={alt} className="block size-full object-cover" />;
}

const FRAME = "aspect-[9/16] w-full overflow-hidden rounded-xl border border-border";
const NOTICE = "flex flex-col justify-center gap-2 border-dashed p-4 text-muted-foreground";
const PRIMARY =
  "inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-game-action px-3 text-center font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)] focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-px disabled:opacity-60";

/** The image once drawn; while it is, or when it could not be, what is going on. */
function Drawn({
  tile,
  file,
  onRetry,
}: {
  tile: ReadyTile;
  file: File | "error" | undefined;
  onRetry: () => void;
}) {
  if (file === "error") {
    return (
      <div role="alert" className={cn(FRAME, NOTICE)}>
        <p className="text-sm font-semibold">{text.loadError}</p>
        <button type="button" onClick={onRetry} className="min-h-11 font-bold underline">
          {text.retry}
        </button>
      </div>
    );
  }
  return (
    <div className={cn(FRAME, "bg-game-night")}>
      {file ? (
        <Picture file={file} alt={text.preview(tile.name, tile.event)} />
      ) : (
        <p className="flex size-full items-center justify-center text-sm text-white">
          {text.loading}
        </p>
      )}
    </div>
  );
}

function Waiting({ title, why }: { title: string; why: string }) {
  return (
    <div className={cn(FRAME, NOTICE)}>
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <p className="font-semibold text-foreground">{title}</p>
      <p className="text-sm break-words">{why}</p>
    </div>
  );
}

/** Sends the files, with the wait and the failure shown on the spot. */
function ShareButton({ files, label }: { files: File[] | null; label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  async function share(all: File[]) {
    setState("busy");
    try {
      await shareFiles(all, text.shareTitle);
      setState("idle");
    } catch (error) {
      reportError(error, "story-share");
      setState("error");
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => files && share(files)}
        disabled={!files || state === "busy"}
        className={PRIMARY}
      >
        {!files ? text.loading : state === "busy" ? text.sharing : label}
      </button>
      {state === "error" && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {text.shareError}
        </p>
      )}
    </div>
  );
}

/**
 * The images of an evening (#2618): the four of them, the ready ones to share at once and the
 * others saying why they wait; or one of them, `open`, with its choice of final.
 */
export function StoryBoard({
  tiles,
  open,
  locked,
}: {
  tiles: StoryBoardTile[];
  /** The id of the image opened; one that is not ready shows the list. */
  open?: string;
  /** No final is locked yet. */
  locked: boolean;
}) {
  const ready = tiles.filter((t): t is ReadyTile => t.ready);
  const opened = ready.find((t) => t.id === open);
  const shown = opened ? [opened] : ready;
  // The same list from one render to the next, as long as the addresses are.
  const key = shown.map((t) => t.src).join(" ");
  const [wanted, setWanted] = useState({ key, shown });
  if (wanted.key !== key) setWanted({ key, shown });
  const { files, retry } = useImageFiles(wanted.shown);
  const fileOf = (tile: ReadyTile) => {
    const file = files[tile.src];
    return file === "error" ? undefined : file;
  };
  const drawn = shown.flatMap((t) => fileOf(t) ?? []);
  const all = shown.length > 0 && drawn.length === shown.length ? drawn : null;
  const failed = shown.some((t) => files[t.src] === "error");

  if (opened) {
    const file = fileOf(opened);
    return (
      <div className="flex flex-col gap-4">
        {opened.choice && (
          <NavSelect
            label={opened.choice.hint}
            value={opened.choice.value}
            options={opened.choice.options}
          />
        )}
        <div className="mx-auto w-full max-w-[270px]">
          <Drawn tile={opened} file={files[opened.src]} onRetry={() => retry(opened)} />
        </div>
        {!failed && (
          <>
            <ShareButton key={opened.src} files={all} label={text.share} />
            <button
              type="button"
              onClick={() => file && downloadFile(file)}
              disabled={!file}
              className="min-h-12 w-full rounded-xl border border-border font-semibold disabled:opacity-60"
            >
              {text.download}
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {locked && <p className="rounded-xl bg-muted px-4 py-3">{text.beforeLock}</p>}
      {ready.length > 0 && (
        <>
          {!failed && <ShareButton key={key} files={all} label={text.shareAll(ready.length)} />}
          <p className="text-sm text-muted-foreground">{text.tapHint}</p>
        </>
      )}
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5">
        {tiles.map((tile) => (
          <li key={tile.id} className="min-w-0">
            {!tile.ready ? (
              <Waiting title={tile.title} why={tile.why} />
            ) : files[tile.src] === "error" ? (
              <Drawn tile={tile} file="error" onRetry={() => retry(tile)} />
            ) : (
              <Link
                href={tile.href}
                aria-label={text.open(tile.name)}
                className="block rounded-xl focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
              >
                <Drawn tile={tile} file={files[tile.src]} onRetry={() => retry(tile)} />
              </Link>
            )}
            <p className="mt-2 leading-5 font-semibold">{tile.name}</p>
            <p className="text-sm break-words text-muted-foreground">{tile.event}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
