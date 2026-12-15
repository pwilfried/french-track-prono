import Link from "next/link";

import { messages } from "../../messages.fr";

const tab = (on: boolean) =>
  on
    ? "flex min-h-11 items-center justify-center rounded-full bg-brand font-bold text-brand-foreground"
    : "flex min-h-11 items-center justify-center rounded-full font-semibold text-muted-foreground";

/** Manager in the back-office (#1307): its rules, and the points computed for each competition. */
export function ManagerTabs({ current }: { current: "rules" | "points" }) {
  return (
    <nav
      aria-label={messages.managerRules.tabs}
      className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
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
    </nav>
  );
}
