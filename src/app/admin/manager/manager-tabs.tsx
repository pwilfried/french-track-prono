import Link from "next/link";

import { messages } from "../../messages.fr";

const tab = (on: boolean) =>
  on
    ? "flex min-h-11 items-center justify-center rounded-full bg-brand font-bold text-brand-foreground"
    : "flex min-h-11 items-center justify-center rounded-full font-semibold text-muted-foreground";

const TABS = [
  { key: "rules", href: "/admin/manager", label: messages.managerRules.rulesTab },
  { key: "prices", href: "/admin/manager/cotes", label: messages.managerRules.pricesTab },
  { key: "mercatos", href: "/admin/manager/mercatos", label: messages.managerRules.mercatosTab },
  { key: "points", href: "/admin/manager/points", label: messages.managerRules.pointsTab },
] as const;

/**
 * Manager in the back-office (#1307): its rules, the points computed for each competition, the
 * athletes' prices, and the Manager express evenings (#2039).
 */
export function ManagerTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav
      aria-label={messages.managerRules.tabs}
      className="grid grid-cols-4 gap-1 rounded-full bg-muted p-1"
    >
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className={tab(current === t.key)}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
