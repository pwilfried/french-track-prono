import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { forgetBrowserPrompt } from "./browser-install-prompt";
import {
  forgetUnsavedMemory,
  INSTALL_MEMORY_KEY,
  INSTALL_VISIT_KEY,
  takePodiumSheet,
} from "./install-offer";
import {
  HomeInstallCard,
  InstallEntry,
  IPhoneRemindersCard,
  PodiumInstallSheet,
} from "./install-prompt";

const text = messages.install;

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

/** Pretends to be another device for one story; the cleanup brings the real user agent back. */
const asDevice = (userAgent: string) => {
  Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
  return () => {
    Reflect.deleteProperty(navigator, "userAgent");
  };
};

const freshDevice = () => {
  forgetBrowserPrompt();
  forgetUnsavedMemory();
  localStorage.removeItem(INSTALL_MEMORY_KEY);
  sessionStorage.removeItem(INSTALL_VISIT_KEY);
};

const memory = () => JSON.parse(localStorage.getItem(INSTALL_MEMORY_KEY) ?? "{}");

const meta = {
  title: "Shell/InstallPrompt",
  component: HomeInstallCard,
  parameters: { nextjs: { appDirectory: true } },
  beforeEach: freshDevice,
  decorators: [
    (Story) => (
      <div className="min-h-64 bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HomeInstallCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The card of the home: the cross means « Plus tard ». */
export const HomeCard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole("link", { name: text.action });
    await expect(link).toHaveAttribute("href", "/installer");
    await userEvent.click(canvas.getByRole("button", { name: text.later }));
    await expect(canvas.queryByRole("link", { name: text.action })).toBeNull();
    await expect(memory().refusals).toBe(1);
  },
};

/** A full storage: it still reads, and refuses every write. */
const fullStorage = () => {
  const { setItem } = Storage.prototype;
  Storage.prototype.setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  return () => {
    Storage.prototype.setItem = setItem;
  };
};

/** The refusal cannot be saved: the cross still closes the card, for as long as the tab lives. */
export const HomeCardWithFullStorage: Story = {
  beforeEach: fullStorage,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: text.later }));
    await expect(canvas.queryByRole("link", { name: text.action })).toBeNull();
  },
};

/** Nor can the sheet be marked as shown: it still opens only once. */
export const PodiumSheetWithFullStorage: Story = {
  render: () => <></>,
  beforeEach: fullStorage,
  play: async () => {
    await expect(takePodiumSheet()).toBe(true);
    await expect(takePodiumSheet()).toBe(false);
  },
};

/** Another moment already made the offer of this visit. */
export const HomeCardAfterAnotherOffer: Story = {
  beforeEach: () => sessionStorage.setItem(INSTALL_VISIT_KEY, "podium"),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("link", { name: text.action })).toBeNull();
  },
};

/** After a podium: « C'est déjà fait » ends every offer on this device. */
export const PodiumSheet: Story = {
  render: () => <PodiumInstallSheet onClose={onClose} />,
  play: async ({ canvasElement }) => {
    const sheet = within(canvasElement).getByRole("dialog", { name: text.sheet.title });
    await userEvent.click(within(sheet).getByRole("button", { name: text.sheet.done }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await expect(memory().done).toBe(true);
  },
};
const onClose = fn();

/** iPhone, not installed: the card stands for the « unsupported » sentence. */
export const IPhoneReminders: Story = {
  render: () => <IPhoneRemindersCard fallback={<p>{messages.notifications.unsupported}</p>} />,
  beforeEach: () => asDevice(IPHONE),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: text.reminders.title })).toBeVisible();
    await expect(canvas.queryByText(messages.notifications.unsupported)).toBeNull();
  },
};

/** Any other device keeps the sentence. */
export const OtherDeviceReminders: Story = {
  render: () => <IPhoneRemindersCard fallback={<p>{messages.notifications.unsupported}</p>} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(messages.notifications.unsupported)).toBeVisible();
  },
};

/** Settings: the row leads to the install page, whatever the device. */
export const SettingsRow: Story = {
  render: () => <InstallEntry />,
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole("link", { name: "Installer l'appli" });
    await expect(link).toHaveAttribute("href", "/installer");
  },
};
