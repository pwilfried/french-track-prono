import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { BidSheet } from "./bid-sheet";

const text = messages.catalogue;

const meta = {
  title: "Manager/BidSheet",
  component: BidSheet,
  args: {
    open: true,
    onClose: fn(),
    action: async () => ({}),
    leagueId: "l1",
    athleteId: "a1",
    name: "Léa Fictive",
    price: 12,
    current: null,
    credits: 80,
    draft: false,
  },
} satisfies Meta<typeof BidSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The amount starts at the price; the credits left after the bid follow it. */
export const Open: Story = {
  play: async () => {
    const sheet = within(await screen.findByRole("dialog"));
    await expect(sheet.getByText(text.leftAfter(68))).toBeVisible();
    await userEvent.click(sheet.getByRole("button", { name: text.more }));
    await expect(sheet.getByText(text.leftAfter(67))).toBeVisible();
  },
};

/** The server refuses the bid: the reason shows in the sheet, the amount typed stays. */
export const Refused: Story = {
  args: { action: async () => ({ error: "MANAGER_BID_OVER_BUDGET" }) },
  play: async () => {
    const sheet = within(await screen.findByRole("dialog"));
    await userEvent.click(sheet.getByRole("button", { name: text.confirm }));
    await waitFor(() =>
      expect(sheet.getByRole("alert")).toHaveTextContent(messages.errors.MANAGER_BID_OVER_BUDGET),
    );
    await expect(sheet.getByRole("spinbutton")).toHaveValue(12);
  },
};

/** The bid went through: the confirmation shows in the sheet, no jump to another screen. */
export const Saved: Story = {
  play: async () => {
    const sheet = within(await screen.findByRole("dialog"));
    await userEvent.click(sheet.getByRole("button", { name: text.confirm }));
    await waitFor(() => expect(sheet.getByRole("status")).toHaveTextContent(text.sheet.saved(12)));
  },
};

/** A long name wraps in the title and the sheet still fits. */
export const LongName: Story = {
  args: { name: "Alexandrine Fictive-Longuenomdefamille de la Tour", current: 20 },
  play: async () => {
    const sheet = within(await screen.findByRole("dialog"));
    await expect(sheet.getByRole("button", { name: text.withdraw })).toBeVisible();
  },
};

/** The network cuts the second bid (#2959): the error replaces the confirmation, the amount stays. */
export const ConnectionLost: Story = {
  args: {
    action: async (_?: unknown, data?: FormData) => {
      if (data?.get("amount") === "13") throw new TypeError("Failed to fetch");
      return {};
    },
  },
  play: async () => {
    const sheet = within(await screen.findByRole("dialog"));
    await userEvent.click(sheet.getByRole("button", { name: text.confirm }));
    await waitFor(() => expect(sheet.getByRole("status")).toBeVisible());
    await userEvent.click(sheet.getByRole("button", { name: text.more }));
    await userEvent.click(sheet.getByRole("button", { name: text.confirm }));
    await waitFor(() =>
      expect(sheet.getByRole("alert")).toHaveTextContent(messages.errors.CONNECTION_LOST),
    );
    await expect(sheet.queryByRole("status")).toBeNull();
    await expect(sheet.getByRole("spinbutton")).toHaveValue(13);
  },
};
