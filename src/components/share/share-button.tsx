"use client";

import { useState } from "react";

import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";

import { shareFiles } from "./share-files";

/**
 * The one button that shares images (#388, #1353, #2618): the native share sheet or a download,
 * with the wait and the failure shown on the spot.
 */
export function ShareButton({
  files,
  title,
  label,
  accessibleName,
  busyLabel,
  errorText,
  name,
  className,
}: {
  /** The images to send, asked at the tap; null while they are not there, the button disabled. */
  files: (() => File[] | Promise<File[]>) | null;
  /** The title given to the share sheet. */
  title: string;
  label: React.ReactNode;
  /** The name of the button when `label` does not say it. */
  accessibleName?: string;
  busyLabel: string;
  errorText: string;
  /** Reported with an error, to tell the buttons apart. */
  name: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  async function share(get: () => File[] | Promise<File[]>) {
    setState("busy");
    try {
      await shareFiles(await get(), title);
      setState("idle");
    } catch (error) {
      reportError(error, name);
      setState("error");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => files && share(files)}
        disabled={!files || state === "busy"}
        aria-label={state === "busy" ? undefined : accessibleName}
        className={cn(
          "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-game-action px-3 text-center font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)] focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-px disabled:opacity-60",
          className,
        )}
      >
        {state === "busy" ? busyLabel : label}
      </button>
      {state === "error" && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {errorText}
        </p>
      )}
    </div>
  );
}
