"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { Check, ChevronLeft, Download, Globe, More, Share } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";

import { useBrowserPrompt } from "./browser-install-prompt";
import { useInstallWay } from "./install-prompt";

const text = messages.install.page;

/** The iPhone « Sur l'écran d'accueil » picture: a plus in a rounded square. */
function AddSquare() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

/** Numbered steps, each with the picture of what to touch. */
function Steps({
  steps,
  icons,
}: {
  steps: readonly (readonly string[])[];
  icons: readonly ReactNode[];
}) {
  return (
    <ol className="flex flex-col gap-2.5">
      {steps.map(([before, strong, after], index) => (
        <li
          key={strong}
          className="flex items-center gap-3.5 rounded-card border border-border bg-card px-4 py-3.5"
        >
          <span
            aria-hidden="true"
            className="w-8 shrink-0 text-center font-game text-4xl leading-none font-black text-game-gold-text"
          >
            {index + 1}
          </span>
          <span className="min-w-0 flex-1">
            {before}
            <strong>{strong}</strong>
            {after}
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-game-inset text-2xl">
            {icons[index]}
          </span>
        </li>
      ))}
    </ol>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

/** Copies the page's address, for the browser the player pastes it in. */
function CopyLink() {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const link = () => `${window.location.origin}/installer`;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={GAME_ACTION_BUTTON}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link());
            setResult("copied");
          } catch {
            // Some in-app browsers refuse the clipboard: the address is then shown.
            setResult("failed");
          }
        }}
      >
        {text.inApp.copy}
      </button>
      <div role="status" className="text-center text-sm font-bold">
        {result === "copied" && text.inApp.copied}
        {result === "failed" && (
          <>
            {text.inApp.copyFailed}{" "}
            <span className="select-all [overflow-wrap:anywhere]">{link()}</span>
          </>
        )}
      </div>
    </div>
  );
}

/** « Retour » goes where the player came from, or home when the page was opened from a mail. */
function Back() {
  const router = useRouter();
  return (
    <Link
      href="/"
      onClick={(event) => {
        if (window.history.length <= 1) return;
        event.preventDefault();
        router.back();
      }}
      className="inline-flex min-h-11 items-center gap-2 self-start font-bold"
    >
      <ChevronLeft className="size-5" />
      {text.back}
    </Link>
  );
}

/**
 * The content for the device in hand: the steps of the iPhone, the browser's button or, when it
 * offers none, written steps, the way out of an in-app browser, or nothing left to do.
 */
export function InstallPage() {
  const way = useInstallWay();
  const { canPrompt, installed, promptInstall } = useBrowserPrompt();
  const [installing, setInstalling] = useState(false);

  const done = way === null || installed;
  const title = done ? text.installed.title : way === "in-app" ? text.inApp.title : text.title;

  let content: ReactNode = null;
  if (done) {
    content = (
      <>
        <p>{installed ? text.installed.done : text.installed.running}</p>
        <Link href="/" className={GAME_ACTION_BUTTON}>
          {text.home}
        </Link>
      </>
    );
  } else if (way === "ios") {
    content = (
      <>
        <p>{text.ios.intro}</p>
        <Steps
          steps={text.ios.steps}
          icons={[<Share key="share" />, <AddSquare key="add" />, <Check key="check" />]}
        />
        <Note>{text.ios.note}</Note>
      </>
    );
  } else if (way === "in-app") {
    content = (
      <>
        <p>{text.inApp.intro}</p>
        <Steps steps={text.inApp.steps} icons={[<More key="more" />, <Globe key="globe" />]} />
        <Note>{text.inApp.note}</Note>
        <CopyLink />
      </>
    );
  } else if (way === "browser" && (canPrompt || installing)) {
    content = (
      <>
        <p>{text.prompt.intro}</p>
        <button
          type="button"
          className={GAME_ACTION_BUTTON}
          disabled={installing}
          onClick={async () => {
            setInstalling(true);
            try {
              await promptInstall();
            } finally {
              setInstalling(false);
            }
          }}
        >
          {installing ? text.prompt.installing : text.prompt.install}
        </button>
        <ul className="flex flex-col gap-3">
          {text.prompt.benefits.map((benefit) => (
            <li key={benefit} className="flex items-center gap-3">
              <Check className="size-6 shrink-0 text-game-gold-text" />
              {benefit}
            </li>
          ))}
        </ul>
      </>
    );
  } else if (way === "browser") {
    content = (
      <>
        <p>{text.manual.intro}</p>
        <Steps
          steps={text.manual.steps}
          icons={[<More key="more" />, <Download key="download" />, <Check key="check" />]}
        />
        <Note>{text.manual.note}</Note>
      </>
    );
  }

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-3">
      <Back />
      <Image
        src="/brand/install-screen.png"
        alt={text.imageAlt}
        width={1200}
        height={480}
        priority
        className="-mx-4 h-auto w-[calc(100%+2rem)] max-w-none"
      />
      <h1 className={`${PAGE_TITLE} mt-2 text-4xl`}>{title}</h1>
      {content}
    </main>
  );
}
