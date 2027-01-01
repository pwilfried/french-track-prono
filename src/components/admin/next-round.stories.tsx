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

const finalAt = (startsAt: string, chosen = false): NextRound => ({
  slug: `final-${startsAt}`,
  round: "final",
  startsAt,
  chosen,
});

/** A night final is written with its true Paris date, not the evening before (#3168). */
export const SingleAtNight: Story = {
  args: { rounds: [finalAt("2027-01-01T23:30:00.000Z", true)] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Finale, sam. 2 janv. 00:30")).toBeVisible();
  },
};

/** In the list too: the night until 6 am, then the morning and the evening, all on Saturday. */
export const ListAtNight: Story = {
  args: {
    rounds: [
      finalAt("2027-01-01T23:30:00.000Z"),
      finalAt("2027-01-02T04:59:00.000Z"),
      finalAt("2027-01-02T05:00:00.000Z"),
      finalAt("2027-01-02T19:00:00.000Z"),
    ],
  },
  play: async ({ canvasElement }) => {
    const options = within(canvasElement).getAllByRole("option");
    await expect(options.slice(1).map((o) => o.textContent?.replace(/^.*, /, ""))).toEqual([
      "sam. 2 janv. 00:30",
      "sam. 2 janv. 05:59",
      "sam. 2 janv. 06:00",
      "sam. 2 janv. 20:00",
    ]);
  },
};

/** No later round in the competition yet. */
export const Empty: Story = {
  args: { rounds: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.nextNone)).toBeVisible();
  },
};
