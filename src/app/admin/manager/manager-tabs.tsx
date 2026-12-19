import Link from "next/link";

import { messages } from "../../messages.fr";

const tab = (on: boolean) =>
  on
    ? "flex min-h-11 items-center justify-center rounded-full bg-brand font-bold text-brand-foreground"
    : "flex min-h-11 items-center justify-center rounded-full font-semibold text-muted-foreground";

/** Manager in the back-office (#1307): its rules, the points computed for each competition, and the athletes' prices. */
export function ManagerTabs({ current }: { current: "rules" | "points" | "prices" }) {
  return (
    <nav
      aria-label={messages.managerRules.tabs}
      className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1"
    >
      <Link
        href="/admin/manager"
        aria-current={current === "rules" ? "page" : undefined}
        className={tab(current === "rules")}
      >
        {messages.managerRules.rulesTab}
      </Link>
      <Link
        href="/admin/manager/points"
        aria-current={current === "points" ? "page" : undefined}
        className={tab(current === "points")}
      >
        {messages.managerRules.pointsTab}
      </Link>
      <Link
        href="/admin/manager/cotes"
        aria-current={current === "prices" ? "page" : undefined}
        className={tab(current === "prices")}
      >
        {messages.managerRules.pricesTab}
      </Link>
    </nav>
  );
}
