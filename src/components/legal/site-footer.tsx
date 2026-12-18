import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Mic } from "@/components/game/icons";

import { FRENCHTRACK_ACCOUNTS, SocialIcon } from "./social-icons";
import { SuggestionLink } from "./suggestion-link";

const text = messages.legal.footer;

const LINKS = [
  { href: "/mentions-legales", label: text.notice },
  { href: "/confidentialite", label: text.privacy },
  { href: "/conditions-utilisation", label: text.terms },
];

const PODCAST = FRENCHTRACK_ACCOUNTS.filter((link) => link.icon === "podcast");
const SOCIALS = FRENCHTRACK_ACCOUNTS.filter((link) => link.icon !== "podcast");

const LEGAL_LINK =
  "flex min-h-11 items-center text-sm text-game-ink-soft hover:text-game-ink hover:underline hover:underline-offset-4";

/**
 * The game-style footer (#1847, boards/1847): finish-line checkers, the brand, the podcast
 * button, FrenchTrack's accounts, « Une idée pour l'app ? » (#1349) and the legal links. Light
 * tokens in light mode, night blue in dark mode (#1880). The accounts are hidden where the page already lists them
 * (`data-social-links="home"`, #711).
 */
export function SiteFooter() {
  return (
    <footer className="mt-auto bg-game-nav text-game-ink">
      <div
        aria-hidden="true"
        className="h-3 bg-[repeating-conic-gradient(var(--game-ink)_0_25%,var(--game-nav)_0_50%)] bg-[length:12px_12px]"
      />
      <div className="mx-auto flex max-w-md flex-col gap-5 px-4 pt-6 pb-8">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex flex-col font-game text-2xl leading-[.86] font-black"
          >
            <span>FRENCH</span>
            <span className="mt-px bg-[#e03020] px-0.5 pt-px text-white">TRACK</span>
          </span>
          <p className="text-sm text-game-ink-soft">{text.tagline}</p>
        </div>
        <nav
          aria-label={text.socialLabel}
          data-social-links="footer"
          className="flex flex-col gap-5"
        >
          {PODCAST.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={text.opensNewTab(text.listenPodcast)}
              className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-game-tab font-extrabold text-game-tab-ink"
            >
              <Mic aria-hidden="true" className="size-5" />
              {text.listenPodcast}
            </a>
          ))}
          <ul className="grid grid-cols-3 gap-2 text-[13px] font-bold">
            {SOCIALS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={text.opensNewTab(link.label)}
                  className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-game-edge-strong"
                >
                  <SocialIcon name={link.icon} />
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <SuggestionLink className="flex min-h-[52px] items-center gap-3 rounded-xl border-2 border-dashed border-game-edge-strong px-3.5 font-bold" />
        <ul
          aria-label={text.legalLabel}
          className="grid grid-cols-2 gap-x-3 border-t border-game-edge-strong pt-2.5"
        >
          {LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className={LEGAL_LINK}>
                {link.label}
              </Link>
            </li>
          ))}
          <li>
            <a href={text.contactHref} className={LEGAL_LINK}>
              {text.contact}
            </a>
          </li>
        </ul>
      </div>
    </footer>
  );
}
