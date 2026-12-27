import type { ReactNode } from "react";

import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";

const TABS = [
  { id: "rules", href: "/admin/manager", label: messages.managerRules.rulesTab },
  { id: "prices", href: "/admin/manager/cotes", label: messages.managerRules.pricesTab },
  { id: "mercatos", href: "/admin/manager/mercatos", label: messages.managerRules.mercatosTab },
  { id: "points", href: "/admin/manager/points", label: messages.managerRules.pointsTab },
] as const;

export type ManagerTab = (typeof TABS)[number]["id"];

const TAB_PREFIX = "manager-tab";
const PANEL = "manager-panel";

/**
 * Manager in the back-office (#1307, #1314): its rules, the athletes' prices, the mercatos under
 * way and the points computed for each competition. Each page is titled by its own tab, and the
 * tabs are the segmented `ViewTabs` of Leagues and Messages (the chosen one reads at night too).
 */
export function ManagerShell({ current, children }: { current: ManagerTab; children: ReactNode }) {
  const title = TABS.find((t) => t.id === current)!.label;
  return (
    <AdminShell title={title} section="manager">
      <ViewTabs
        label={messages.managerRules.tabs}
        tabs={TABS}
        selected={current}
        idPrefix={TAB_PREFIX}
        panelId={PANEL}
        pendingLabel={messages.loading.page}
        fit
      />
      <div
        id={PANEL}
        {...tabPanelProps(TABS.length, TAB_PREFIX, current)}
        className="flex flex-col gap-4"
      >
        {children}
      </div>
    </AdminShell>
  );
}
