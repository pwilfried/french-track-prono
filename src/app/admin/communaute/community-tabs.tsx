import { ViewTabs, type ViewTab } from "@/components/ui/view-tabs";

import { messages } from "../../messages.fr";

const text = messages.adminCommunity;

/** The three tools of the community block, side by side: announcements, polls, push (#1328). */
export function CommunityTabs({ selected }: { selected: "announcements" | "push" }) {
  const tabs: ViewTab[] = [
    { id: "announcements", label: text.tabs.announcements, href: "/admin/communaute" },
    { id: "polls", label: text.tabs.polls, href: "/admin/communaute#poll-form" },
    { id: "push", label: text.tabs.push, href: "/admin/communaute/push" },
  ];
  return (
    <ViewTabs
      label={text.tabsLabel}
      tabs={tabs}
      selected={selected}
      idPrefix="community-tab"
      panelId="community-panel"
      tone="game"
    />
  );
}
