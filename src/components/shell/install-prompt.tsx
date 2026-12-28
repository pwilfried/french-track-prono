"use client";

import Image from "next/image";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { ChevronRight, Download } from "@/components/game/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { type InstallWay, isIPhone } from "@/domain/install-prompt";

import { markDone, refuse, thisDevice, useInstallOffer } from "./install-offer";

const text = messages.install;

const noSubscription = () => () => {};
/**
 * How this device installs the app: null once it runs from the home screen, undefined on the server,
 * where the device is not known.
 */
export function useInstallWay(): InstallWay | null | undefined {
  return useSyncExternalStore(noSubscription, thisDevice, () => undefined);
}

const AppIcon = () => (
  <Image src="/icons/icon-192.png" alt="" width={56} height={56} className="rounded-[13px]" />
);

/** The home screen of a phone with the app on it, on the podium sheet and the install page. */
export function InstallPicture({ className, priority }: { className: string; priority?: boolean }) {
  return (
    <Image
      src="/brand/install-screen.png"
      alt={text.page.imageAlt}
      width={1200}
      height={480}
      priority={priority}
      className={className}
    />
  );
}

const CARD_TITLE = "font-game text-2xl leading-none font-black uppercase";

/** The card of the player's home, under what to play, while the app is not installed. */
export function HomeInstallCard() {
  if (!useInstallOffer("home")) return null;
  return (
    <section
      aria-labelledby="home-install-title"
      className="flex flex-col gap-2.5 rounded-card border border-border bg-card p-4"
    >
      <div className="flex items-start gap-3.5">
        <AppIcon />
        <h2 id="home-install-title" className={`${CARD_TITLE} min-w-0 flex-1 pt-0.5`}>
          {text.card.title}
        </h2>
        <button
          type="button"
          onClick={refuse}
          aria-label={text.later}
          className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-2xl leading-none text-muted-foreground hover:bg-muted"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <p className="text-muted-foreground">{text.card.body}</p>
      <Link
        href="/installer"
        className="mt-1 inline-flex min-h-12 items-center justify-center rounded-[14px] bg-foreground px-4 font-bold text-background"
      >
        {text.action}
      </Link>
    </section>
  );
}

/** The sheet over the event page, after a podium: « Plus tard », the cross or « C'est déjà fait ». */
export function PodiumInstallSheet({ onClose }: { onClose: () => void }) {
  const later = () => {
    refuse();
    onClose();
  };
  return (
    <BottomSheet game open onClose={later} title={text.sheet.title}>
      <div className="flex flex-col gap-4">
        <p className="rounded-[14px] bg-game-win px-3.5 py-3 font-extrabold text-game-night">
          {messages.prediction.savedShort}
        </p>
        <InstallPicture className="h-auto w-full rounded-[14px]" />
        <p>{text.sheet.body}</p>
        <Link href="/installer" className={GAME_ACTION_BUTTON}>
          {text.action}
        </Link>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={later} className={QUIET}>
            {text.later}
          </button>
          <button
            type="button"
            onClick={() => {
              markDone();
              onClose();
            }}
            className={QUIET}
          >
            {text.sheet.done}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

const QUIET = "min-h-12 rounded-[14px] bg-game-inset px-3 font-semibold";

const onIPhone = () => isIPhone(navigator.userAgent);

/**
 * « Sur iPhone, il faut d'abord l'appli »: stands for `fallback` on an iPhone that does not run the
 * app from its home screen, since web push works only there.
 */
export function IPhoneRemindersCard({ fallback = null }: { fallback?: ReactNode }) {
  const iPhone = useSyncExternalStore(noSubscription, onIPhone, () => false);
  return iPhone ? <RemindersCard fallback={fallback} /> : fallback;
}

/** Only mounted on an iPhone, so that no other device spends its visit's offer here. */
function RemindersCard({ fallback }: { fallback: ReactNode }) {
  const offered = useInstallOffer("reminders");
  if (!offered) return fallback;
  return (
    <section
      aria-labelledby="reminders-install-title"
      className="flex flex-col gap-3 rounded-card border-2 border-game-gold bg-card p-4"
    >
      <div className="flex items-center gap-3.5">
        <AppIcon />
        <h2 id="reminders-install-title" className={`${CARD_TITLE} min-w-0 flex-1`}>
          {text.reminders.title}
        </h2>
      </div>
      <p className="text-muted-foreground">{text.reminders.body}</p>
      <Link href="/installer" className={GAME_ACTION_BUTTON}>
        {text.action}
      </Link>
    </section>
  );
}

/** The settings row that leads to the install page, hidden once the app is installed. */
export function InstallEntry() {
  const way = useInstallWay();

  if (!way) return null;
  return (
    <Link href="/installer" className="flex min-h-[60px] items-center gap-3 px-4 py-2">
      <Download className="size-6 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 font-bold">{messages.settings.install}</span>
      <ChevronRight className="size-5 shrink-0" />
    </Link>
  );
}
