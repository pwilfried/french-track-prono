import Link from "next/link";
import type { ReactNode } from "react";

import { PAGE_TITLE } from "@/components/game/section-title";
import { cn } from "@/lib/utils";

import { messages } from "../../messages.fr";
import { AdminMenuWithTodo, AdminTabs, type AdminSection } from "./admin-menu";

/** The back-office band, the back link, the title and the sections menu of an admin page. */
export function AdminShell({
  title,
  back,
  action,
  kicker,
  section,
  wide = false,
  children,
}: {
  title: ReactNode;
  back?: { href: string; label: string };
  /** A button on the right of the back link (the gear of an event, #1302). */
  action?: ReactNode;
  /** A short line above the title (« Épreuve 1 sur 2 à saisir », #1303). */
  kicker?: ReactNode;
  section?: AdminSection;
  /** A list page (#380): the content takes the whole width beside the menu. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <AdminBand />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col lg:flex-row">
        {section && (
          // No Suspense: a streamed menu would replace a drop-down already opened.
          <AdminMenuWithTodo section={section} />
        )}
        <div
          className={cn(
            "mx-auto flex w-full min-w-0 flex-col gap-4 px-4 py-4 lg:py-8",
            wide ? "max-w-md md:max-w-none lg:px-8" : "max-w-md lg:max-w-2xl",
          )}
        >
          {(back || action) && (
            <div className="flex items-center justify-between gap-3">
              {back && (
                <Link
                  href={back.href}
                  className="inline-flex min-h-11 items-center font-semibold text-brand dark:text-secondary"
                >
                  ‹ {back.label}
                </Link>
              )}
              {action}
            </div>
          )}
          {kicker && <p className="-mb-3 text-sm font-bold text-muted-foreground">{kicker}</p>}
          <h1 className={`${PAGE_TITLE} text-4xl [overflow-wrap:anywhere]`}>{title}</h1>
          {section && !back && <AdminTabs section={section} />}
          {children}
        </div>
      </div>
    </main>
  );
}

/** The message of an admin action, read from the address (`?enregistre=1`, `?erreur=CODE`). */
export function ActionNotice({ saved, error }: { saved: boolean; error: string | null }) {
  if (error) {
    return (
      <p
        role="alert"
        className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
      >
        {error}
      </p>
    );
  }
  return saved ? (
    <p
      role="status"
      className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
    >
      {messages.adminAthletes.saved}
    </p>
  ) : null;
}

/** Top of every back-office page: the red band, with a link to the site and signing out. */
export function AdminBand() {
  return (
    <div className="flex items-center justify-between gap-3 bg-primary px-4 text-primary-foreground">
      <p className="py-1 text-sm font-bold">{messages.admin.band}</p>
      <div className="flex items-center gap-4">
        <Link href="/" className="inline-flex min-h-11 items-center text-sm font-bold underline">
          {messages.admin.viewSite}
        </Link>
        <form action="/auth/sign-out" method="post">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center text-sm font-bold underline"
          >
            {messages.admin.signOut}
          </button>
        </form>
      </div>
    </div>
  );
}
