import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { ScaleReview } from "./scale-review";

const next = {
  value: "next",
  title: "À la prochaine compétition",
  hint: "Meeting de Rivemont, samedi 9 janvier. Les compétitions en cours gardent l'ancien barème.",
  save: "Enregistrer pour le 9 janvier",
  announcement: {
    title: "Le barème change",
    subtitle: "À partir de Meeting de Rivemont : podium parfait 4 pts.",
  },
};
const correct = {
  value: "salle",
  title: "Corriger une erreur",
  hint: "Championnats en salle, en cours : tous ses points sont recalculés. Annonce obligatoire.",
  save: "Corriger et recalculer",
  announcement: {
    title: "Barème corrigé",
    subtitle: "Championnats en salle : podium parfait 4 pts. Points recalculés.",
  },
};

const meta = {
  title: "Admin/ScaleReview",
  component: ScaleReview,
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    changes: [{ key: "perfect_podium", before: 3, after: 4 }],
    whens: [next, correct],
    action: fn(async () => ({})),
  },
} satisfies Meta<typeof ScaleReview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The next competition is proposed, the announcement is written; it can be left out. */
export const Next: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("radio", { name: /prochaine compétition/ })).toBeChecked();
    await expect(canvas.getByLabelText("Texte de l'annonce")).toHaveValue(
      next.announcement.subtitle,
    );
    await userEvent.click(canvas.getByRole("switch", { name: "Prévenir les joueurs" }));
    await expect(canvas.queryByLabelText("Texte de l'annonce")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Enregistrer pour le 9 janvier" }));
    await expect(args.action).toHaveBeenCalledOnce();
    const data = (args.action as ReturnType<typeof fn>).mock.calls[0]![1] as FormData;
    await expect(Object.fromEntries(data)).toEqual({ perfect_podium: "4", when: "next" });
  },
};

/** A correction: a reason, an announcement that cannot be left out, and what was typed is kept. */
export const Correction: Story = {
  args: { action: fn(async () => ({ error: "SCALE_REASON_INVALID" as const })) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: /Corriger une erreur/ }));
    await expect(canvas.getByRole("switch", { name: "Prévenir les joueurs" })).toBeDisabled();
    await expect(canvas.getByRole("switch", { name: "Prévenir les joueurs" })).toBeChecked();
    const title = canvas.getByLabelText("Titre de l'annonce");
    await userEvent.clear(title);
    await userEvent.type(title, "Oups");
    await userEvent.click(canvas.getByRole("button", { name: "Corriger et recalculer" }));

    await expect(await canvas.findByRole("alert")).toHaveTextContent("Écris le motif");
    await expect(title).toHaveValue("Oups");
    await expect(canvas.getByRole("radio", { name: /Corriger une erreur/ })).toBeChecked();
    const data = (args.action as ReturnType<typeof fn>).mock.calls[0]![1] as FormData;
    await expect(Object.fromEntries(data)).toEqual({
      perfect_podium: "4",
      when: "salle",
      reason: "Erreur dans le barème",
      notify: "on",
      title: "Oups",
      subtitle: correct.announcement.subtitle,
    });
  },
};

/** No competition to come, a name that never ends. */
export const LongText: Story = {
  args: {
    whens: [
      { ...next, save: "Enregistrer le barème", hint: "Aucune compétition à venir." },
      { ...correct, hint: `${"Championnatsinternationaux".repeat(4)}, en cours.` },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Enregistrer le barème" })).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
