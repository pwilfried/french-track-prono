import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { CancelRest } from "./cancel-rest";

const text = messages.adminEvent.cancellation;
const rest = messages.admin.cancelRest;
const cancel = fn(async (): Promise<{ error?: "CANCELLATION_NOTHING_LEFT" }> => ({}));

const meta = {
  title: "Admin/CancelRest",
  component: CancelRest,
  args: {
    slug: "meeting-demo",
    competition: "Meeting démo de Londres",
    effects: { finals: 11, jokers: 168, unchanged: 3 },
    action: cancel,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    cancel.mockClear();
    cancel.mockResolvedValue({});
  },
} satisfies Meta<typeof CancelRest>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openSheet(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: rest.open }));
  return within(within(canvasElement).getByRole("dialog", { name: rest.title }));
}

/** What changes is counted first; one reason, then the button says how many finals. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(sheet.getByText("Meeting démo de Londres, 14 finales")).toBeVisible();
    for (const count of ["11", "168", "3"]) await expect(sheet.getByText(count)).toBeVisible();
    await expect(sheet.getByRole("button", { name: text.pick })).toBeDisabled();
    await userEvent.click(sheet.getByRole("button", { name: text.reasons.weather }));
    await userEvent.click(sheet.getByRole("button", { name: "Annuler les 11 finales" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    const [, data] = cancel.mock.calls[0] as unknown as [unknown, FormData];
    await expect(data.get("slug")).toBe("meeting-demo");
    await expect(data.get("reason")).toBe("weather");
  },
};

/** One final left, no joker on it, nothing else in the competition; a long name wraps. */
export const OneFinal: Story = {
  args: {
    competition:
      "Championnats régionaux d'athlétisme en plein air de la saison d'été, deuxième tour",
    effects: { finals: 1, jokers: 0, unchanged: 0 },
  },
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(sheet.getAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(sheet.getByRole("button", { name: text.reasons.withdrawn }));
    await expect(sheet.getByRole("button", { name: "Annuler la finale" })).toBeEnabled();
  },
};

/** The numbers could not be read: nothing can be sent. */
export const WithoutEffects: Story = {
  args: { effects: null },
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(sheet.getByRole("alert")).toHaveTextContent(messages.errors.EVENTS_UNAVAILABLE);
    await expect(sheet.queryByRole("button", { name: text.pick })).toBeNull();
  },
};

/** Every result came in meanwhile: refused in the sheet. */
export const Refused: Story = {
  play: async ({ canvasElement }) => {
    cancel.mockResolvedValue({ error: "CANCELLATION_NOTHING_LEFT" });
    const sheet = await openSheet(canvasElement);
    await userEvent.click(sheet.getByRole("button", { name: text.reasons.weather }));
    await userEvent.click(sheet.getByRole("button", { name: rest.submit(11) }));
    await expect(await sheet.findByRole("alert")).toHaveTextContent(
      messages.errors.CANCELLATION_NOTHING_LEFT,
    );
  },
};
