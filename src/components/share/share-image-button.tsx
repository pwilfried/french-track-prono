"use client";

import { useState } from "react";

import { reportError } from "@/lib/report-error";

/** What the button says, from the messages file. */
export type ShareImageText = {
  share: string;
  preparing: string;
  error: string;
  fileName: string;
  shareTitle: string;
};

/**
 * Shares an image drawn by the server for the signed-in player (#388, #1353): the native share
 * sheet when the device can share an image (mobile), a download otherwise.
 */
export function ShareImageButton(props: {
  /** The route that draws the image, for the signed-in player only. */
  href: string;
  text: ShareImageText;
  /** The visible label; `text.share` when absent. */
  label?: React.ReactNode;
  /** Reported with an error, to tell the cards apart. */
  name: string;
}) {
  const { text } = props;
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  async function share() {
    setState("busy");
    try {
      const response = await fetch(props.href);
      if (!response.ok) throw new Error(`${props.name}: ${response.status}`);
      const file = new File([await response.blob()], text.fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: text.shareTitle });
        } catch (error) {
          // Closing the share sheet is not an error.
          if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
        }
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = text.fileName;
        link.click();
        URL.revokeObjectURL(url);
      }
      setState("idle");
    } catch (error) {
      reportError(error, props.name);
      setState("error");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={share}
        disabled={state === "busy"}
        aria-label={state === "busy" ? undefined : text.share}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-game-action px-3 text-center font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)] focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-px disabled:opacity-60"
      >
        {state === "busy" ? text.preparing : (props.label ?? text.share)}
      </button>
      {state === "error" && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {text.error}
        </p>
      )}
    </div>
  );
}
