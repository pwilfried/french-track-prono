import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { messages } from "@/app/messages.fr";

import {
  SkeletonBar,
  SkeletonBib,
  SkeletonCard,
  SkeletonLanes,
  SkeletonPodium,
  SkeletonTabs,
} from "./game-skeleton";
import { PageSkeleton } from "./page-skeleton";

/** An event while it loads: podium and lanes, the loading text read once, the drawings silent. */
function EventSkeleton() {
  return (
    <PageSkeleton label={messages.loading.event}>
      <SkeletonBar className="h-8 w-3/4" />
      <SkeletonPodium />
      <SkeletonLanes count={5} rowClassName="h-14" />
    </PageSkeleton>
  );
}

function ListSkeleton() {
  return (
    <PageSkeleton label={messages.events.loading}>
      <SkeletonCard className="flex items-center gap-3 p-3">
        <SkeletonBib className="h-10 w-12" />
        <span className="flex flex-1 flex-col gap-2">
          <SkeletonBar className="h-4 w-3/4" />
          <SkeletonBar className="w-2/5" />
        </span>
      </SkeletonCard>
      <SkeletonTabs count={4} />
      <SkeletonLanes count={4} withPill />
    </PageSkeleton>
  );
}

const meta = {
  title: "Shell/GameSkeleton",
  component: EventSkeleton,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof EventSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (width: number, dark: boolean) => [
  (Story: () => React.ReactElement) => (
    <div
      className={dark ? "game-night bg-game-page" : "bg-game-page"}
      style={{ width, minHeight: 640 }}
    >
      <Story />
    </div>
  ),
];

export const Light390: Story = {
  decorators: frame(390, false),
  play: async ({ canvasElement }) => {
    // The loading text is announced once; every drawing is hidden from screen readers.
    await expect(canvasElement.querySelectorAll('[role="status"]').length).toBe(1);
    await expect(canvasElement.textContent).toBe(messages.loading.event);
  },
};
export const Dark390: Story = { decorators: frame(390, true) };
export const Light320: Story = { decorators: frame(320, false) };
export const Dark320: Story = { decorators: frame(320, true) };
export const ListLight390: Story = {
  render: () => <ListSkeleton />,
  decorators: frame(390, false),
};
export const ListDark320: Story = { render: () => <ListSkeleton />, decorators: frame(320, true) };
