import Link from "next/link";

import { getAdminTodo, type AdminTodo } from "@/application/admin-todo";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseClubAdminRepository,
  createSupabaseLeagueModerationRepository,
  createSupabaseMomentReactionRepository,
  createSupabaseResultBacklog,
  createSupabaseSuggestionRepository,
} from "@/infra";
import { cn } from "@/lib/utils";

import { demoLoginEnabled } from "../../demo-login";
import { messages } from "../../messages.fr";
import { getSessionClient } from "../../session";
import { reportError } from "@/lib/report-error";

const text = messages.adminCompetitions;

export type AdminSection = keyof typeof text.section;

/** The sections of the back-office: the dashboard, then four groups, then the pre-prod tools. */
const GROUPS: { key: keyof typeof text.groups | null; items: [string, AdminSection][] }[] = [
  { key: null, items: [["/admin/tableau-de-bord", "dashboard"]] },
  {
    key: "game",
    items: [
      ["/admin", "results"],
      ["/admin/competitions", "competitions"],
      ["/admin/bareme", "scale"],
      ["/admin/jokers", "jokers"],
      ["/admin/manager", "manager"],
      ["/admin/trophees", "trophies"],
    ],
  },
  {
    key: "data",
    items: [
      ["/admin/athletes", "athletes"],
      ["/admin/meetings", "meetings"],
      ["/admin/disciplines", "disciplines"],
      ["/admin/clubs", "clubs"],
    ],
  },
  {
    key: "community",
    items: [
      ["/admin/joueurs", "players"],
      ["/admin/ligues", "leagues"],
      ["/admin/communaute", "community"],
      ["/admin/communaute/push", "push"],
      ["/admin/le-saviez-vous", "funFacts"],
      ["/admin/idees", "ideas"],
    ],
  },
  {
    key: "admin",
    items: [
      ["/admin/equipe", "team"],
      ["/admin/historique", "history"],
    ],
  },
  // Only on pre-production, never in production.
  { key: "test", items: [["/admin/joueurs-demo", "demoPlayers"]] },
];

const COUNTED: Partial<Record<AdminSection, keyof AdminTodo>> = {
  results: "results",
  athletes: "athletes",
  clubs: "clubs",
  leagues: "leagues",
  ideas: "ideas",
};

/** Everything that waits, for the badge of the dashboard. */
function totalTodo(todo: AdminTodo | null) {
  return todo ? Object.values(todo).reduce<number>((sum, n) => sum + (n ?? 0), 0) : 0;
}

/**
 * The sections, each link named after its page (#950). The counter is its description, not part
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
  return GROUPS.filter((group) => group.key !== "test" || demoLoginEnabled()).map((group) => (
    <div key={group.key ?? group.items[0]![1]} className="flex flex-col gap-1">
      {group.key && (
        <p className="px-3 pb-1 pt-3 text-sm font-bold text-muted-foreground">
          {text.groups[group.key]}
        </p>
      )}
      {group.items.map(([href, key]) => {
        const field = COUNTED[key];
        const count = key === "dashboard" ? totalTodo(todo) : field && todo ? todo[field] : null;
        const current = key === section;
        const todoId = `${menu}-${key}-todo`;
        const nameId = `${menu}-${key}-name`;
        const helpId = `${menu}-${key}-help`;
        const dashed = group.key === "test";
        return (
          <Link
            key={key}
            href={href}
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
                {text.section[key]}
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
  ));
}

/**
 * The back-office menu: a side column on a computer, a drop-down on a phone (no script needed).
 * The counters say what waits in Soirées, Athlètes, Clubs, Ligues and the Boîte à idées.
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
            {text.section[section]}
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

/** The menu with its counters, read with the admin's session. */
export async function AdminMenuWithTodo({ section }: { section: AdminSection }) {
  let todo: AdminTodo | null = null;
  try {
    const client = await getSessionClient();
    todo = await getAdminTodo({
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
  }
  return <AdminMenu section={section} todo={todo} />;
}
