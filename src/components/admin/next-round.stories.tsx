import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { NextRound } from "@/application/edit-competition";

import { NextRoundCard } from "./next-round";

const text = messages.rounds;
const choose = fn(async (data: FormData) => void data);
const semi = (n: number, chosen = false): NextRound => ({
  slug: `semi-${n}`,
  round: "semi",
  startsAt: `2099-06-10T18:${n}5:00.000Z`,
  chosen,
});

const meta = {
  title: "Admin/NextRoundCard",
  component: NextRoundCard,
  args: { slug: "heat-1", rounds: [semi(1), semi(2)], action: choose },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    choose.mockClear();
  },
} satisfies Meta<typeof NextRoundCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two semi-finals: the admin chooses, nothing is chosen for them. */
export const ToChoose: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement);
    await expect(card.getByText(text.nextToChoose)).toBeVisible();
    const list = card.getByRole("combobox", { name: text.next });
    await expect(list).toHaveValue("");
    await userEvent.selectOptions(list, "semi-2");
    await userEvent.click(card.getByRole("button", { name: text.nextSubmit }));
    await waitFor(() => expect(choose).toHaveBeenCalled());
    await expect(Object.fromEntries(choose.mock.calls[0]![0])).toMatchObject({
      eventSlug: "heat-1",
      next: "semi-2",
    });
  },
};

export const Chosen: Story = {
  args: { rounds: [semi(1), semi(2, true)] },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement);
    await expect(card.getByRole("combobox", { name: text.next })).toHaveValue("semi-2");
    await expect(card.queryByText(text.nextToChoose)).toBeNull();
  },
};

/** A single next round needs no choice: it is only said. */
export const Single: Story = {
  args: { rounds: [{ ...semi(1, true), slug: "final", round: "final" }] },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement);
    await expect(card.getByText(/^Finale, .*20:15$/)).toBeVisible();
    await expect(card.queryByRole("button")).toBeNull();
  },
};

/** No later round in the competition yet. */
export const Empty: Story = {
  args: { rounds: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.nextNone)).toBeVisible();
  },
};
