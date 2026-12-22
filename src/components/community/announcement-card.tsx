import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { Announcement } from "@/domain/community";
import { cn } from "@/lib/utils";

import { AnnouncementGlyph, COMMUNITY_CARD, TileIcon } from "./community-tile";

const text = messages.community.announcement;

const pill =
  "inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-full px-5 text-sm font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold";

/** The link of an announcement: an https address opens a new tab, a page of the app stays here. */
export function AnnouncementLink({
  link,
  label,
  className,
  children,
  onOpen,
}: {
  link: string;
  label: string;
  className: string;
  /** What the link shows instead of its label (the label still names it). */
  children?: React.ReactNode;
  /** Called when the player opens the link (the aggregated click counter, #1328). */
  onOpen?: () => void;
}) {
  if (link.startsWith("/")) {
    return (
      <Link href={link} className={className} onClick={onOpen}>
        {children ?? label}
      </Link>
    );
  }
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onOpen}
      aria-label={messages.legal.footer.opensNewTab(label)}
      className={className}
    >
      {children ?? label}
    </a>
  );
}

/**
 * An announcement of FrenchTrack (#673): its kind, a short title and subtitle typed by the admin,
 * a link. A new episode is a night-blue card with « Écouter l'épisode ».
 */
export function AnnouncementCard({ announcement }: { announcement: Announcement }) {
  const { kind, title, subtitle, link } = announcement;
  if (kind === "episode") {
    return (
      <article className="flex flex-col gap-2 rounded-2xl border border-game-edge bg-game-night p-4 text-white">
        <p className="flex items-center gap-2 text-sm font-bold text-[#d9e4f5]">
          <span aria-hidden className="grid size-6 place-items-center">
            <AnnouncementGlyph kind={kind} />
          </span>
          {text.label.episode}
        </p>
        <h3 className="font-game text-2xl leading-tight font-black break-words uppercase">
          {title}
        </h3>
        {subtitle && <p className="text-sm break-words text-[#d9e4f5]">{subtitle}</p>}
        {link && (
          <AnnouncementLink
            link={link}
            label={text.listen}
            className={cn(pill, "bg-white text-game-night hover:bg-white/90")}
          />
        )}
      </article>
    );
  }
  return (
    <article className={cn(COMMUNITY_CARD, "flex items-start gap-3")}>
      <TileIcon>
        <AnnouncementGlyph kind={kind} />
      </TileIcon>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-bold text-game-ink-soft">{text.label[kind]}</p>
        <h3 className="leading-tight font-bold break-words text-game-ink">{title}</h3>
        {subtitle && <p className="text-sm break-words text-game-ink-soft">{subtitle}</p>}
        {link && (
          <AnnouncementLink
            link={link}
            label={text.see}
            className="inline-flex min-h-11 items-center self-start text-sm font-bold text-game-ink underline underline-offset-4 focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
          />
        )}
      </div>
    </article>
  );
}
