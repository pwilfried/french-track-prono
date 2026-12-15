"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

/**
 * A bottom sheet over the page (#659, #661), in a modal dialog: the browser keeps the focus inside,
 * Escape closes it, and so do its « Fermer » button and a touch outside. `header` sits under the
 * title (search, filters, tabs); `children` scroll below it.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  header,
  children,
  className,
  game = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  header?: ReactNode;
  children: ReactNode;
  /** Its colours, for a screen of the game direction (#1453). */
  className?: string;
  /** The game direction (#1608): a round × to close, the title in Barlow Condensed, game tokens. */
  game?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal?.();
    if (!open && element.open) element.close?.();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        // Handled here so that the browser's own cancel does not close it behind React's back.
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      onClick={(event) => {
        // A touch on the backdrop lands on the dialog itself, outside the sheet.
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        "m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-hidden rounded-t-3xl p-0 md:mx-auto md:mb-auto md:max-w-lg md:rounded-3xl",
        game
          ? "bg-game-card text-game-ink backdrop:bg-game-night/45"
          : "bg-background text-foreground backdrop:bg-black/50",
        className,
      )}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div
          className={cn(
            "flex flex-col gap-3 px-4 pb-3 pt-4",
            game ? "border-b border-game-edge" : "border-b border-border",
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              id={titleId}
              className={cn(
                game
                  ? "min-w-0 font-game text-xl font-black uppercase leading-tight"
                  : "font-display text-xl font-extrabold",
              )}
            >
              {title}
            </h2>
            {game ? (
              <button
                type="button"
                onClick={onClose}
                aria-label={messages.competitions.sheet.close}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-game-edge-strong text-2xl leading-none text-game-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold"
              >
                <span aria-hidden="true">×</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold"
              >
                {messages.competitions.sheet.close}
              </button>
            )}
          </div>
          {header}
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-6 pt-3">{children}</div>
      </div>
    </dialog>
  );
}
