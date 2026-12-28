import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { STORY_MIN_PREDICTIONS } from "@/domain/evening-story";
import { messages } from "@/app/messages.fr";

import { NavSelect, StoryBoard, type StoryBoardTile } from "./story-board";

const text = messages.adminStories;

// One dot, as a PNG: each image its own address.
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgOPP/PwAFFQK2nq0ZJwAAAABJRU5ErkJggg==";

const ready = (
  id: keyof typeof text.names,
  event: string,
  choice: Extract<StoryBoardTile, { ready: true }>["choice"] = null,
  src = `${PIXEL}#${id}`,
): StoryBoardTile => ({
  id,
  name: text.names[id],
  event,
  fileName: text.fileName("2031-01-08", id),
  ready: true,
  src,
  href: `/admin/stories?visuel=${id}`,
  choice,
});

const waiting = (
  id: keyof typeof text.names,
  event: string,
  title: string,
  why: string,
): StoryBoardTile => ({
  id,
  name: text.names[id],
  event,
  fileName: text.fileName("2031-01-08", id),
  ready: false,
  title,
  why,
});

const finals = {
  hint: text.hints.podium,
  value: "a",
  options: [
    { value: "a", label: "1500 m hommes", href: "/admin/stories?finale=a" },
    { value: "b", label: "3000 m steeple femmes", href: "/admin/stories?finale=b" },
  ],
};

const all = [
  ready("pronos", "60 m femmes"),
  ready("podium", "1500 m hommes", finals),
  ready("defi", "60 m femmes"),
  ready("bilan", "9 finales"),
];

const meta = {
  title: "Admin/StoryBoard",
  component: StoryBoard,
  args: { tiles: all, locked: false },
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StoryBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every image ready: they are shared at once when all are drawn. */
export const Ready: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Partager les 4 visuels" })).toBeEnabled(),
    );
    await expect(canvas.getAllByRole("img")).toHaveLength(4);
  },
};

/** During the evening: one ready, the others say why they wait, long names wrap. */
export const Waiting: Story = {
  args: {
    tiles: [
      ready("pronos", "Perche hommes"),
      waiting("podium", "1500 m femmes", text.waits.NO_RESULT, text.noResult("1500 m femmes")),
      waiting(
        "defi",
        "800 m femmes",
        text.waits.TOO_FEW_PREDICTIONS,
        text.tooFew(12, STORY_MIN_PREDICTIONS),
      ),
      waiting("bilan", "7 finales au programme", text.waits.FINALS_LEFT, text.finalsLeft(6)),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Partager le visuel prêt" })).toBeEnabled(),
    );
    await expect(canvas.getByText(text.tooFew(12, STORY_MIN_PREDICTIONS))).toBeVisible();
  },
};

/** Before the lock: nothing to share. */
export const BeforeLock: Story = {
  args: {
    locked: true,
    tiles: (["pronos", "podium", "defi", "bilan"] as const).map((id) =>
      waiting(id, text.upcomingFinal, text.waits.NOT_LOCKED, text.lockAt("2031-01-16T19:00:00Z")),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.beforeLock)).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** One image opened: another final can be chosen, then shared or downloaded. */
export const Opened: Story = {
  args: { open: "podium" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("button", { name: text.share })).toBeEnabled());
    await expect(canvas.getByRole("button", { name: text.download })).toBeEnabled();
    const choice = canvas.getByLabelText(text.hints.podium);
    await userEvent.selectOptions(choice, "b");
    await expect(choice).toHaveValue("b");
  },
};

/** An image that could not be drawn says so, and can be asked again. */
export const Failed: Story = {
  args: { tiles: [ready("bilan", "9 finales", null, "/no-such-image.png")] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(text.loadError)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.retry }));
    await expect(await canvas.findByText(text.loadError)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Partager/ })).toBeNull();
  },
};

/** The choice of the evening, with a long name. */
export const Evenings: Story = {
  render: () => (
    <NavSelect
      label={text.evening}
      value="a"
      options={[
        {
          value: "a",
          label: "Championnats de France Élite en salle de Clermont-Ferrand, 28 février",
          href: "/admin/stories",
        },
      ]}
    />
  ),
};
