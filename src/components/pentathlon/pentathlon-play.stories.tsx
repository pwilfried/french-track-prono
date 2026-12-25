import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import type { AnsweredQuestion, PentathlonAthlete } from "@/application/pentathlon";

import { PentathlonPlay } from "./pentathlon-play";

const question = (n: number, over: Partial<AnsweredQuestion>): AnsweredQuestion => ({
  id: `q${n}`,
  label: "Une question ?",
  answerType: "yes_no",
  help: null,
  choices: null,
  points: 1000,
  pointsPerGap: null,
  answer: null,
  athlete: null,
  ...over,
});
const QUESTIONS = [
  question(1, {
    label: "Combien de médailles pour la France ?",
    answerType: "number",
    help: "Relais compris.",
    pointsPerGap: 200,
  }),
  question(2, { label: "Quel pays en tête des médailles ?", answerType: "country" }),
  question(3, {
    label: "Combien de records du monde ?",
    answerType: "choice",
    choices: ["Aucun", "Un seul", "Deux", "Trois ou plus"],
  }),
  question(4, { label: "Qui repart avec le plus de médailles ?", answerType: "athlete" }),
  question(5, {
    label: "Quelle famille offre sa première médaille à la France ?",
    answerType: "family",
  }),
];
const ATHLETES: PentathlonAthlete[] = [
  {
    athleteId: "a1",
    name: "Démo Tavi Robinson",
    countryCode: "JAM",
    disciplines: ["100 m", "200 m"],
  },
  { athleteId: "a2", name: "Démo Ada Brennan", countryCode: "USA", disciplines: ["400 m"] },
];
const ANSWERS = ["6", "BOT", "Deux", "a1", "impala"];
const answered = QUESTIONS.map((q, i) => ({
  ...q,
  answer: ANSWERS[i]!,
  athlete: q.answerType === "athlete" ? { name: "Démo Tavi Robinson", countryCode: "JAM" } : null,
}));

const meta = {
  title: "Pentathlon/PentathlonPlay",
  component: PentathlonPlay,
  args: {
    questions: QUESTIONS,
    athletes: ATHLETES,
    locked: false,
    when: "vendredi 10 septembre à 20:30",
    path: "/competitions/mondiaux/pentathlon",
    competition: "Mondiaux de Pékin",
    save: fn(async () => ({})),
    search: fn(async (query: string) => ({
      athletes: ATHLETES.filter((a) => a.name.toLowerCase().includes(query.toLowerCase())),
    })),
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PentathlonPlay>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty: the first question; then each kind of answer, saved as given, up to the five together. */
export const FiveQuestions: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const next = () => userEvent.click(canvas.getByRole("button", { name: "Suivant" }));
    await expect(canvas.getByText(/200 de moins par écart\. Relais compris\./)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Un de plus" }));
    await userEvent.click(canvas.getByRole("button", { name: "Un de plus" }));
    await expect(canvas.getByRole("textbox")).toHaveValue("2");
    await next();
    await expect(args.save).toHaveBeenLastCalledWith("q1", "2");

    await expect(canvas.getByRole("button", { name: "Passer" })).toBeVisible();
    await userEvent.selectOptions(canvas.getByRole("combobox"), "Botswana");
    await expect(args.save).toHaveBeenLastCalledWith("q2", "BOT");
    await userEvent.click(canvas.getByRole("button", { name: /Kenya/ }));
    await expect(args.save).toHaveBeenLastCalledWith("q2", "KEN");
    await expect(canvas.getByRole("combobox")).toHaveValue("");
    await next();

    await userEvent.click(canvas.getByRole("button", { name: "Trois ou plus" }));
    await next();
    await userEvent.type(canvas.getByRole("searchbox"), "ada");
    await waitFor(() => expect(canvas.queryByRole("button", { name: /Tavi Robinson/ })).toBeNull());
    await expect(args.search).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole("button", { name: /Ada Brennan/ }));
    await expect(args.save).toHaveBeenLastCalledWith("q4", "a2");
    await next();

    await userEvent.click(canvas.getByRole("button", { name: /Haies/ }));
    await expect(canvas.getByRole("button", { name: /Haies/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Terminer" }));
    await expect(await canvas.findByRole("heading", { name: "C'est enregistré" })).toBeVisible();
    const rows = canvas.getAllByRole("listitem");
    await expect(rows.map((row) => row.querySelector("b")?.textContent)).toEqual([
      "2",
      "Kenya",
      "Trois ou plus",
      "Démo Ada Brennan",
      "Haies",
    ]);
  },
};

/** The number is typed too, within its bounds; the zero on screen counts once the player goes on. */
export const TypedNumber: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole("textbox");
    await userEvent.clear(field);
    await expect(args.save).not.toHaveBeenCalled();
    await userEvent.type(field, "a12");
    await expect(field).toHaveValue("12");
    await expect(args.save).toHaveBeenLastCalledWith("q1", "12");
    await userEvent.clear(field);
    await userEvent.tab();
    await expect(field).toHaveValue("12");
  },
};

export const ZeroCounts: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Suivant" }));
    await expect(args.save).toHaveBeenCalledWith("q1", "0");
  },
};

/** Come back with some answers: the first question left; « Terminer » tells what is missing. */
export const Incomplete: Story = {
  args: { questions: answered.map((q, i) => (i === 2 ? { ...q, answer: null } : q)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Question 3, sans réponse" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Question 5, répondue" }));
    await userEvent.click(canvas.getByRole("button", { name: "Terminer" }));
    await expect(canvas.getByRole("heading", { name: "Il en manque 1" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Répondre à la question 3" }));
    await expect(canvas.getByRole("heading", { name: /records du monde/ })).toHaveFocus();
  },
};

/** All answered: the five together, each still changeable. */
export const Saved: Story = {
  args: { questions: answered },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "C'est enregistré" })).toBeVisible();
    await expect(canvas.getByText("Botswana")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Changer la réponse 4" }));
    await expect(canvas.getByRole("button", { name: /Tavi Robinson/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/** After the lock: the answers, nothing to change nor to share. */
export const Locked: Story = {
  args: {
    locked: true,
    questions: answered.map((q, i) => (i === 4 ? { ...q, answer: null } : q)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "C'est fermé" })).toBeVisible();
    await expect(canvas.getByText("Pas de réponse")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** Saving: one save at a time, only the last of the taps made meanwhile is sent. */
export const Saving: Story = {
  args: { save: fn(() => new Promise<{ error?: string }>(() => {})) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const more = canvas.getByRole("button", { name: "Un de plus" });
    for (let i = 0; i < 4; i++) await userEvent.click(more);
    await expect(canvas.getByText("Enregistrement en cours…")).toBeVisible();
    await expect(args.save).toHaveBeenCalledTimes(1);
  },
};

/** Refused (the lock passed meanwhile): the error, and the last saved answer again. */
export const Refused: Story = {
  args: {
    questions: QUESTIONS.map((q, i) => (i === 0 ? { ...q, answer: "6" } : q)),
    save: fn(async () => ({ error: "Trop tard : la première épreuve est partie." })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Question 1, répondue" }));
    await userEvent.click(canvas.getByRole("button", { name: "Un de plus" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Trop tard");
    await expect(canvas.getByRole("textbox")).toHaveValue("6");
  },
};

/** Before the start lists: no athlete to choose yet, the question is passed. */
export const NoAthleteYet: Story = {
  args: {
    athletes: [],
    questions: answered.map((q, i) => (i === 3 ? { ...q, answer: null, athlete: null } : q)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/engagés ne sont pas encore connus/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Passer" })).toBeVisible();
  },
};

/** Long texts at 320 px, « Oui ou non » question. */
export const LongText: Story = {
  args: {
    questions: [
      question(1, {
        label:
          "Un record du monde tombera-t-il pendant l'épreuve reine du dernier soir des championnats internationaux ?",
        help: "Seuls les records homologués par la fédération internationale avant la fin de la saison comptent.",
      }),
      ...QUESTIONS.slice(1),
    ],
  },
  decorators: [
    (Story) => (
      <div className="flex w-[288px] flex-col gap-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Oui" }));
    await expect(canvas.getByRole("button", { name: "Oui" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
