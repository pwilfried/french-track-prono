import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { forgetBrowserPrompt } from "./browser-install-prompt";
import { InstallPage } from "./install-page";

const meta = {
  title: "Shell/InstallPage",
  component: InstallPage,
  parameters: { nextjs: { appDirectory: true } },
  beforeEach: () => forgetBrowserPrompt(),
} satisfies Meta<typeof InstallPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const INSTAGRAM = `${IPHONE} Instagram 357.0.0.25.101`;

/** Pretends to be another device for one story; the cleanup brings the real user agent back. */
const asDevice = (userAgent: string) => () => {
  forgetBrowserPrompt();
  Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
  return () => {
    Reflect.deleteProperty(navigator, "userAgent");
  };
};

export const IPhone: Story = {
  beforeEach: asDevice(IPHONE),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByRole("listitem")).toHaveLength(3);
    await expect(canvas.getByText("Sur l'écran d'accueil")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** In-app browser: the longest content, with the link to copy. */
export const InAppBrowser: Story = {
  beforeEach: asDevice(INSTAGRAM),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const writeText = fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      await userEvent.click(await canvas.findByRole("button", { name: "Copier le lien" }));
      await expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/installer`);
      await expect(await canvas.findByText("Lien copié.")).toBeVisible();
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  },
};

/** A browser that offers no prompt: written steps, never a dead button. */
export const BrowserWithoutPrompt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByRole("listitem")).toHaveLength(3);
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** Chrome: one button, then the confirmation once the browser has installed the app. */
export const BrowserWithPrompt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const prompt = fn(async () => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    window.dispatchEvent(
      Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt }),
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Installer" }));
    await expect(prompt).toHaveBeenCalled();
    await expect(await canvas.findByText("L'appli est installée")).toBeVisible();
  },
};

/** Opened from the home screen: nothing to install, a link home. */
export const Standalone: Story = {
  beforeEach: () => {
    forgetBrowserPrompt();
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    return () => {
      Reflect.deleteProperty(navigator, "standalone");
    };
  },
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole("link", { name: "Aller à l'accueil" });
    await expect(link).toHaveAttribute("href", "/");
  },
};
