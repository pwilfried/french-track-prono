import Link from "next/link";
import { cache } from "react";

import { getAdminTodo, type AdminTodo } from "@/application/admin-todo";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseClubAdminRepository,
  createSupabaseLeagueModerationRepository,
  createSupabaseMomentReactionRepository,
  createSupabaseResultBacklog,
  createSupabaseSuggestionRepository,
} from "@/infra";
import { ViewTabs, type ViewTab } from "@/components/ui/view-tabs";
import { cn } from "@/lib/utils";

import { demoLoginEnabled } from "../../demo-login";
import { messages } from "../../messages.fr";
import { getSessionClient } from "../../session";
import { reportError } from "@/lib/report-error";

const text = messages.adminCompetitions;

export type AdminSection = keyof typeof text.section;

/** One tab of an entry: its page, and the section that page is drawn under. */
type AdminTab = { id: string; href: string; section?: AdminSection; label?: string };

type EntryKey = keyof typeof text.entry;

/**
 * The ten entries of the back-office menu (#2308); the pages they gather are tabs, never more
 * than four. The first tab is where the entry leads. The old addresses stay as they are.
 */
const ENTRIES: { key: EntryKey; tabs: AdminTab[] }[] = [
  {
    key: "todo",
    tabs: [
      { id: "dashboard", href: "/admin/tableau-de-bord", section: "dashboard" },
      { id: "results", href: "/admin", section: "results" },
    ],
  },
  {
    key: "competitions",
    tabs: [{ id: "competitions", href: "/admin/competitions", section: "competitions" }],
  },
  {
    key: "athletes",
    tabs: [
      { id: "athletes", href: "/admin/athletes", section: "athletes" },
      { id: "meetings", href: "/admin/meetings", section: "meetings" },
      { id: "disciplines", href: "/admin/disciplines", section: "disciplines" },
    ],
  },
  {
    key: "players",
    tabs: [
      { id: "players", href: "/admin/joueurs", section: "players" },
      { id: "clubs", href: "/admin/clubs", section: "clubs" },
    ],
  },
  { key: "leagues", tabs: [{ id: "leagues", href: "/admin/ligues", section: "leagues" }] },
  { key: "manager", tabs: [{ id: "manager", href: "/admin/manager", section: "manager" }] },
  {
    key: "messages",
    tabs: [
      { id: "community", href: "/admin/communaute", section: "community" },
      {
        id: "polls",
        href: "/admin/communaute#poll-form",
        label: messages.adminCommunity.tabs.polls,
      },
      { id: "push", href: "/admin/communaute/push", section: "push" },
      { id: "funFacts", href: "/admin/le-saviez-vous", section: "funFacts" },
    ],
  },
  { key: "ideas", tabs: [{ id: "ideas", href: "/admin/idees", section: "ideas" }] },
  {
    key: "rules",
    tabs: [
      { id: "scale", href: "/admin/bareme", section: "scale" },
      { id: "jokers", href: "/admin/jokers", section: "jokers" },
      { id: "trophies", href: "/admin/recompenses", section: "trophies" },
    ],
  },
  {
    key: "admin",
    tabs: [
      { id: "team", href: "/admin/equipe", section: "team" },
      { id: "history", href: "/admin/historique", section: "history" },
    ],
  },
  // Only on pre-production, never in production.
  {
    key: "test",
    tabs: [{ id: "demoPlayers", href: "/admin/joueurs-demo", section: "demoPlayers" }],
  },
];

const COUNTED: Partial<Record<AdminSection, keyof AdminTodo>> = {
  results: "results",
  athletes: "athletes",
  clubs: "clubs",
  leagues: "leagues",
  ideas: "ideas",
};

/** What waits on a tab (« Soirées 2 »). */
function tabCount(tab: AdminTab, todo: AdminTodo | null) {
  const field = tab.section && COUNTED[tab.section];
  return field && todo ? (todo[field] ?? 0) : 0;
}

const entryOf = (section: AdminSection) =>
  ENTRIES.find((entry) => entry.tabs.some((tab) => tab.section === section))!;

/** Everything that waits, for the badge of « À faire ». */
function totalTodo(todo: AdminTodo | null) {
  return todo ? Object.values(todo).reduce<number>((sum, n) => sum + (n ?? 0), 0) : 0;
}

/** What waits in an entry: the total for « À faire », the sum of its tabs for the others. */
function entryCount(entry: (typeof ENTRIES)[number], todo: AdminTodo | null) {
  return entry.key === "todo"
    ? totalTodo(todo)
    : entry.tabs.reduce((sum, tab) => sum + tabCount(tab, todo), 0);
}

/**
 * The entries, each link named after its entry (#950). The counter is its description, not part
 * of its name; `menu` keeps the ids apart, as the menu is drawn twice (computer and phone).
 */
function Links({
  menu,
  section,
  todo,
}: {
  menu: string;
  section: AdminSection;
  todo: AdminTodo | null;
}) {
  const here = entryOf(section);
  return (
    <div className="flex flex-col gap-1">
      {ENTRIES.filter((entry) => entry.key !== "test" || demoLoginEnabled()).map((entry) => {
        const key = entry.key;
        const count = entryCount(entry, todo);
        const current = entry === here;
        const todoId = `${menu}-${key}-todo`;
        const nameId = `${menu}-${key}-name`;
        const helpId = `${menu}-${key}-help`;
        const dashed = key === "test";
        return (
          <Link
            key={key}
            href={entry.tabs[0]!.href}
            aria-current={current ? "page" : undefined}
            aria-labelledby={nameId}
            aria-describedby={count ? `${helpId} ${todoId}` : helpId}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-xl px-3 py-1.5",
              dashed && "border-2 border-dashed border-border",
              current
                ? "bg-game-night text-game-lane dark:bg-game-lane dark:text-game-night"
                : "text-foreground hover:bg-brand-soft",
            )}
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span id={nameId} className="font-semibold">
                {text.entry[key]}
              </span>
              <span
                id={helpId}
                className={cn(
                  "text-xs",
                  current ? "text-game-lane/80 dark:text-game-night/80" : "text-muted-foreground",
                )}
              >
                {text.help[key]}
              </span>
            </span>
            {count ? (
              <span id={todoId} aria-hidden="true" className="sr-only">
                {text.todo(count)}
              </span>
            ) : null}
            {count ? (
              <span
                aria-hidden="true"
                className="rounded-full bg-game-gold px-2 py-0.5 font-game text-base font-bold tabular-nums leading-5 text-game-night"
              >
                {count}
              </span>
            ) : null}
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="shrink-0 opacity-60"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * The back-office menu: a side column on a computer, a drop-down on a phone (no script needed).
 * The counters say what waits in each entry (#2308).
 */
function AdminMenu({ section, todo }: { section: AdminSection; todo: AdminTodo | null }) {
  return (
    <>
      <nav
        aria-label={text.sections}
        className="hidden w-60 shrink-0 flex-col border-r border-border px-3 py-6 lg:flex"
      >
        <Links menu="side" section={section} todo={todo} />
      </nav>
      <nav aria-label={text.sections} className="px-4 pt-4 lg:hidden">
        {/* A new key on each section closes the drop-down after a navigation. */}
        <details key={section} className="group rounded-2xl border-2 border-border bg-card">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-bold [&::-webkit-details-marker]:hidden">
            {text.entry[entryOf(section).key]}
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="transition-transform group-open:rotate-180 motion-reduce:transition-none"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <div className="flex flex-col gap-1 px-2 pb-3">
            <Links menu="drop" section={section} todo={todo} />
          </div>
        </details>
      </nav>
    </>
  );
}

/** What waits, read once per request: the menu and the tabs both show it. */
const readTodo = cache(async (): Promise<AdminTodo | null> => {
  try {
    const client = await getSessionClient();
    return await getAdminTodo({
      backlog: createSupabaseResultBacklog(client),
      clubs: createSupabaseClubAdminRepository(client),
      moderation: createSupabaseLeagueModerationRepository(client),
      feedReports: createSupabaseMomentReactionRepository(client),
      suggestions: createSupabaseSuggestionRepository(client),
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ now: new Date() });
  } catch (error) {
    // The menu still works without its counters.
    reportError(error, "admin-menu");
    return null;
  }
});

/** The menu with its counters, read with the admin's session. */
export async function AdminMenuWithTodo({ section }: { section: AdminSection }) {
  return <AdminMenu section={section} todo={await readTodo()} />;
}

/**
 * The tabs of the entry a page belongs to (3 or 4 at most, never two rows): the pages the menu
 * used to list one by one (#2308). Nothing shows for an entry with a single page.
 */
export async function AdminTabs({ section }: { section: AdminSection }) {
  const entry = entryOf(section);
  if (entry.tabs.length < 2) return null;
  const todo = await readTodo();
  const tabs: ViewTab[] = entry.tabs.map((tab) => {
    const count = tabCount(tab, todo);
    return {
      id: tab.id,
      label: tab.label ?? text.section[tab.section!],
      href: tab.href,
      badge: count > 0 ? { count, srLabel: text.todo(count) } : undefined,
    };
  });
  const selected = entry.tabs.find((tab) => tab.section === section)!.id;
  return (
    <ViewTabs
      label={text.entry[entry.key]}
      tabs={tabs}
      selected={selected}
      idPrefix="admin-tab"
      panelId="admin-panel"
      tone="game"
      fit
    />
  );
}
