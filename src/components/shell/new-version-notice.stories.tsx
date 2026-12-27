import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { noticeNewVersion } from "@/lib/new-version";

import { NewVersionNotice } from "./new-version-notice";

const meta = {
  title: "Shell/NewVersionNotice",
  component: NewVersionNotice,
  parameters: { nextjs: { appDirectory: true } },
  args: { reload: fn() },
} satisfies Meta<typeof NewVersionNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const title = "Une nouvelle version est en ligne";

/** Nothing until an action of the page is refused; then the button loads the page, once. */
export const AfterARefusedAction: Story = {
  play: async ({ args }) => {
    await expect(screen.queryByRole("dialog")).toBeNull();
    noticeNewVersion(new UnrecognizedActionError("not found"));
    const sheet = await screen.findByRole("dialog", { name: title });
    await expect(sheet).toHaveTextContent("Ta dernière action n'a pas été enregistrée.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Recharger la page" }));
    await expect(args.reload).toHaveBeenCalledOnce();
    await expect(
      within(sheet).getByRole("button", { name: "Chargement en cours…" }),
    ).toBeDisabled();
  },
};

/** Closed to copy what was typed, it comes back at the next refused action. */
export const ClosedThenBack: Story = {
  play: async () => {
    noticeNewVersion(new UnrecognizedActionError("not found"));
    await screen.findByRole("dialog", { name: title });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    noticeNewVersion(new UnrecognizedActionError("not found"));
    await expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
  },
};
