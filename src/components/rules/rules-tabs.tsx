import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.rules;

const TABS = [
  { key: "pronos", href: "/regles" },
  { key: "manager", href: "/regles/manager" },
] as const;

/**
 * The two games of « Comment jouer » (#2105): one address each, so the link of a tab can be sent.
 * Links, not a script: the current one is `aria-current="page"` and filled.
 */
export function RulesTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav
      aria-label={text.tabsLabel}
      className="grid grid-cols-2 gap-1 rounded-full border border-border bg-muted p-1"
    >
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center justify-center rounded-full px-3 text-center text-sm font-bold focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
            tab.key === current
              ? "bg-nuit text-white dark:bg-game-gold dark:text-nuit"
              : "text-muted-foreground",
          )}
        >
          {text.tabs[tab.key]}
        </Link>
      ))}
    </nav>
  );
}
