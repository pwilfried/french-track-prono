import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { JoinWithCodeView } from "./join-with-code";

const meta = {
  title: "Manager/JoinWithCodeView",
  component: JoinWithCodeView,
  decorators: [
    (Story) => (
      <div className="bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JoinWithCodeView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByLabelText(/code/i)).toHaveAttribute("maxlength", "12");
  },
};

export const Checking: Story = {
  args: { pending: true, defaultValue: "ABCD1234" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button")).toBeDisabled();
  },
};

export const Refused: Story = {
  args: { error: "LEAGUE_NOT_FOUND", defaultValue: "ZZZZ" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeVisible();
  },
};

export const LongCode: Story = { args: { defaultValue: "ABCDEFGHIJKL" } };
