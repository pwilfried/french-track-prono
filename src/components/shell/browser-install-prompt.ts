"use client";

import { useSyncExternalStore } from "react";

import { markDone } from "./install-offer";

/** The browser event that lets a page offer "add to home screen" (Chrome, Edge, Android). */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<unknown>;
  userChoice?: Promise<unknown>;
};

// The browser fires its event once per page load, on whatever page the player is: it is kept here
// from the start (the root layout imports this module), so that a later screen still has it.
let state: { deferred: BeforeInstallPromptEvent | null; installed: boolean } = {
  deferred: null,
  installed: false,
};
const EMPTY = state;
const listeners = new Set<() => void>();

function set(next: typeof state) {
  state = next;
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    set({ deferred: event as BeforeInstallPromptEvent, installed: false });
  });
  window.addEventListener("appinstalled", () => {
    // Installed: nothing left to offer on this device (#2597).
    markDone();
    set({ deferred: null, installed: true });
  });
}

/** Forgets what the browser said (stories). */
export const forgetBrowserPrompt = () => set(EMPTY);

/** Opens the browser's own install dialog, and comes back once the player has answered. */
async function promptInstall() {
  const { deferred } = state;
  if (!deferred) return;
  try {
    await deferred.prompt();
    await deferred.userChoice;
  } finally {
    // The browser's prompt can only be shown once.
    set({ ...state, deferred: null });
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether the browser allows the install right now, or has just done it. */
export function useBrowserPrompt() {
  const { deferred, installed } = useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
  return { canPrompt: deferred !== null, installed, promptInstall };
}
