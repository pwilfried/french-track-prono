import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { FamilyReminder } from "./family-reminder";

const meta = {
  title: "Leaderboard/FamilyReminder",
  component: FamilyReminder,
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FamilyReminder>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No discipline ticked: the link opens « Privé » in the profile. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(messages.familyRanking.reminder)).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: messages.familyRanking.reminderLink }),
    ).toHaveAttribute("href", "/profil/modifier?section=discipline#ma-discipline");
  },
};
