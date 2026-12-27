import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { CancelEvent, CancelledEvent } from "./cancel-event";

const text = messages.adminEvent.cancellation;
const cancel = fn(async (): Promise<{ error?: "CANCELLATION_HAS_RESULT" }> => ({}));

const meta = {
  title: "Admin/CancelEvent",
  component: CancelEvent,
  args: {
    slug: "perche-hommes",
    subtitle: text.subtitle("Perche hommes", "19:35"),
    effects: { players: 219, jokers: 34, teams: 5 },
    postponeHref: "/admin/perche-hommes?reglages=1",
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
} satisfies Meta<typeof CancelEvent>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openSheet(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: text.open }));
  return within(within(canvasElement).getByRole("dialog", { name: text.title }));
}

/** A reason first, then the button; what changes is counted before it is sent. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(sheet.getByText("219")).toBeVisible();
    await expect(sheet.getByRole("button", { name: text.pick })).toBeDisabled();
    await expect(sheet.getByRole("link", { name: text.postponed })).toHaveAttribute(
      "href",
      "/admin/perche-hommes?reglages=1",
    );
    await userEvent.click(sheet.getByText(text.reasons.weather));
    await userEvent.click(sheet.getByRole("button", { name: text.title }));
    await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    const [, data] = cancel.mock.calls[0] as unknown as [unknown, FormData];
    await expect(data.get("reason")).toBe("weather");
  },
};

/** Another reason is written, in 80 characters at most. */
export const OtherReason: Story = {
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await userEvent.click(sheet.getByText(text.reasons.other));
    await expect(sheet.getByRole("button", { name: text.pick })).toBeDisabled();
    const note = sheet.getByRole("textbox", { name: new RegExp(text.note) });
    await userEvent.type(note, "a".repeat(90));
    await expect(note).toHaveValue("a".repeat(80));
    await expect(sheet.getByRole("button", { name: text.title })).toBeEnabled();
  },
};

/** The effects could not be read: the sheet still works. */
export const WithoutEffects: Story = {
  args: { effects: null },
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(sheet.queryByText(text.effects)).toBeNull();
  },
};

/** The result came in meanwhile: refused in the sheet, the reason kept. */
export const Refused: Story = {
  play: async ({ canvasElement }) => {
    cancel.mockResolvedValue({ error: "CANCELLATION_HAS_RESULT" });
    const sheet = await openSheet(canvasElement);
    await userEvent.click(sheet.getByText(text.reasons.no_finisher));
    await userEvent.click(sheet.getByRole("button", { name: text.title }));
    await expect(await sheet.findByRole("alert")).toHaveTextContent(
      messages.errors.CANCELLATION_HAS_RESULT,
    );
    await expect(
      sheet.getByRole("button", { name: text.reasons.no_finisher, pressed: true }),
    ).toBeVisible();
    // Sent again as it is: the reason goes with it.
    await userEvent.click(sheet.getByRole("button", { name: text.title }));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(2));
    const [, data] = cancel.mock.calls[1] as unknown as [unknown, FormData];
    await expect(data.get("reason")).toBe("no_finisher");
  },
};

/** The event cancelled, with the longest reason: « Rétablir l'épreuve » in its place. */
export const Cancelled: Story = {
  render: () => (
    <CancelledEvent
      slug="perche-hommes"
      cancellation={{
        reason: "other",
        note: "Matelas de réception trempé, concours arrêté par le jury avant la 1re barre.",
      }}
      effects={{ players: 219, jokers: 34, teams: 5 }}
      action={cancel}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/0 point pour les 219 joueurs, 34 jokers rendus\./),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.restore }));
    await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  },
};
