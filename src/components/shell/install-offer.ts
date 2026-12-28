"use client";

import { useEffect, useSyncExternalStore } from "react";

import {
  type InstallMemory,
  type InstallOffer,
  installWay,
  type InstallWay,
  NO_INSTALL_MEMORY,
  offersInstall,
  refuseInstall,
} from "@/domain/install-prompt";

/** What the device remembers of the offers, and which one this visit (this tab) already made. */
export const INSTALL_MEMORY_KEY = "ftp.install";
export const INSTALL_VISIT_KEY = "ftp.install.visit";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function thisDevice(): InstallWay | null {
  return installWay({
    userAgent: navigator.userAgent,
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });
}

// A full storage still reads but refuses writes: what it refused is kept here until a reload,
// with the number of refusals of this tab that are in no saved memory.
let unsaved: { memory: InstallMemory; newRefusals: number } | null = null;

/** Forgets what could not be saved (stories). */
export const forgetUnsavedMemory = () => {
  unsaved = null;
};

/** Another tab may have saved since this one kept its copy: what either of them knows stays. */
function readMemory(): InstallMemory {
  const saved: InstallMemory = {
    ...NO_INSTALL_MEMORY,
    ...(JSON.parse(localStorage.getItem(INSTALL_MEMORY_KEY) ?? "{}") as Partial<InstallMemory>),
  };
  if (!unsaved) return saved;
  const { memory, newRefusals } = unsaved;
  return {
    done: saved.done || memory.done,
    // The other tab's refusals plus ours; ours alone if the storage was emptied since.
    refusals: Math.max((Number(saved.refusals) || 0) + newRefusals, memory.refusals),
    // A date edited by hand is not a number: it must not erase ours.
    refusedAt: Math.max(Number(saved.refusedAt) || 0, Number(memory.refusedAt) || 0) || null,
    podiumSheetShown: saved.podiumSheetShown || memory.podiumSheetShown,
  };
}

/** Storage can throw (private mode, blocked site data): nothing is then offered. */
function mayOffer(moment: InstallOffer, way: InstallWay | null): boolean {
  try {
    return offersInstall(moment, {
      way,
      memory: readMemory(),
      offeredThisVisit: sessionStorage.getItem(INSTALL_VISIT_KEY) as InstallOffer | null,
      now: Date.now(),
    });
  } catch {
    return false;
  }
}

function remember(change: (memory: InstallMemory) => InstallMemory) {
  try {
    const current = readMemory();
    const next = change(current);
    try {
      localStorage.setItem(INSTALL_MEMORY_KEY, JSON.stringify(next));
      unsaved = null;
    } catch {
      const added = Number(next.refusals) - Number(current.refusals) || 0;
      unsaved = { memory: next, newRefusals: (unsaved?.newRefusals ?? 0) + added };
    }
  } catch {
    // Storage that cannot be read offers nothing in the first place.
  }
  for (const listener of listeners) listener();
}

function claimVisit(moment: InstallOffer) {
  try {
    sessionStorage.setItem(INSTALL_VISIT_KEY, moment);
  } catch {
    // Same as above.
  }
}

export const refuse = () => remember((memory) => refuseInstall(memory, Date.now()));
export const markDone = () => remember((memory) => ({ ...memory, done: true }));

/** Whether a card of this moment shows; showing it is the offer of the visit. */
export function useInstallOffer(moment: InstallOffer): boolean {
  const offered = useSyncExternalStore(
    subscribe,
    () => mayOffer(moment, thisDevice()),
    () => false,
  );
  useEffect(() => {
    if (offered) claimVisit(moment);
  }, [offered, moment]);
  return offered;
}

/** Whether to open the sheet after a podium, once per device; marks it shown. */
export function takePodiumSheet(): boolean {
  if (!mayOffer("podium", thisDevice())) return false;
  claimVisit("podium");
  remember((memory) => ({ ...memory, podiumSheetShown: true }));
  return true;
}
