/**
 * The championship pentathlon (#2339, #1833): five questions on the season's major championship,
 * set by the admin and published once. The bounds below are those of the database
 * (`bonus_questions`); the lock follows the competition's first event, so it is not set here.
 */

export const PENTATHLON_SIZE = 5;
export const PENTATHLON_ANSWER_TYPES = [
  "number",
  "choice",
  "country",
  "athlete",
  "family",
  "yes_no",
] as const;
export type PentathlonAnswerType = (typeof PENTATHLON_ANSWER_TYPES)[number];

export const PENTATHLON_LABEL_MAX_LENGTH = 200;
export const PENTATHLON_HELP_MAX_LENGTH = 300;
export const PENTATHLON_CHOICE_MAX_LENGTH = 60;
export const PENTATHLON_CHOICES_MIN = 2;
export const PENTATHLON_CHOICES_MAX = 8;
export const PENTATHLON_POINTS_MAX = 10000;
/** Points of a right answer, and lost per gap on a number, as proposed (boards/1833). */
export const PENTATHLON_DEFAULT_POINTS = 1000;
export const PENTATHLON_DEFAULT_POINTS_PER_GAP = 200;

export type PentathlonQuestion = {
  label: string;
  answerType: PentathlonAnswerType;
  /** A line under the question for the players; null without one. */
  help: string | null;
  /** The proposed choices of a `choice` question, in order; null for any other type. */
  choices: string[] | null;
  points: number;
  /** Points lost per gap on a `number` question (never below zero); null for any other type. */
  pointsPerGap: number | null;
};

export type PentathlonDraft = {
  /** Opens to the players at midnight, Paris time, of this day (YYYY-MM-DD). */
  opensOn: string;
  questions: PentathlonQuestion[];
};

export type PentathlonError =
  | "PENTATHLON_INCOMPLETE"
  | "PENTATHLON_TEXT_INVALID"
  | "PENTATHLON_CHOICES_INVALID"
  | "PENTATHLON_POINTS_INVALID"
  | "PENTATHLON_OPENING_INVALID";

/** Where a pentathlon stands, as the competition sheet shows it: to create, draft, published. */
export type PentathlonState = "new" | "draft" | "published";

export function pentathlonState(pentathlon: { publishedAt: string | null } | null) {
  if (!pentathlon) return "new" as const;
  return pentathlon.publishedAt ? ("published" as const) : ("draft" as const);
}

/** The total shown to the admin: the points of five right answers. */
export function pentathlonTotal(questions: Pick<PentathlonQuestion, "points">[]): number {
  return questions.reduce((sum, q) => sum + (Number.isFinite(q.points) ? q.points : 0), 0);
}

/** The texts of the five proposed questions (they live in the messages of the interface). */
export type PentathlonDefaultTexts = {
  questions: readonly { label: string; help?: string }[];
  recordChoices: readonly string[];
};

const DEFAULT_TYPES: PentathlonAnswerType[] = ["number", "country", "choice", "athlete", "family"];

/** The day one month before `day` (YYYY-MM-DD), the last of that month when it is shorter. */
function monthBefore(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const previous = new Date(Date.UTC(year, month - 2, 1));
  const lastDay = new Date(
    Date.UTC(previous.getUTCFullYear(), previous.getUTCMonth() + 1, 0),
  ).getUTCDate();
  previous.setUTCDate(Math.min(date, lastDay));
  return previous.toISOString().slice(0, 10);
}

/**
 * The five questions proposed before the first save (boards/1833): medals of France, first
 * country, world records, most decorated athlete, family of the first French medal; 1 000 points
 * each, opening a month before the competition starts.
 */
export function defaultPentathlon(
  startsOn: string,
  texts: PentathlonDefaultTexts,
): PentathlonDraft {
  return {
    opensOn: monthBefore(startsOn),
    questions: DEFAULT_TYPES.map((answerType, i) => ({
      label: texts.questions[i]?.label ?? "",
      answerType,
      help: texts.questions[i]?.help ?? null,
      choices: answerType === "choice" ? [...texts.recordChoices] : null,
      points: PENTATHLON_DEFAULT_POINTS,
      pointsPerGap: answerType === "number" ? PENTATHLON_DEFAULT_POINTS_PER_GAP : null,
    })),
  };
}

function isDay(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

const wholeBetween = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

type Refusal = { error: PentathlonError; position?: number };

function checkQuestion(q: PentathlonQuestion): PentathlonQuestion | PentathlonError {
  const label = q.label.trim();
  const help = q.help?.trim() || null;
  if (
    !label ||
    label.length > PENTATHLON_LABEL_MAX_LENGTH ||
    (help?.length ?? 0) > PENTATHLON_HELP_MAX_LENGTH ||
    !PENTATHLON_ANSWER_TYPES.includes(q.answerType)
  ) {
    return "PENTATHLON_TEXT_INVALID";
  }
  let choices: string[] | null = null;
  if (q.answerType === "choice") {
    choices = (q.choices ?? []).map((c) => c.trim()).filter(Boolean);
    if (
      choices.length < PENTATHLON_CHOICES_MIN ||
      choices.length > PENTATHLON_CHOICES_MAX ||
      choices.some((c) => c.length > PENTATHLON_CHOICE_MAX_LENGTH) ||
      new Set(choices.map((c) => c.toLowerCase())).size !== choices.length
    ) {
      return "PENTATHLON_CHOICES_INVALID";
    }
  }
  if (!wholeBetween(q.points, 1, PENTATHLON_POINTS_MAX)) return "PENTATHLON_POINTS_INVALID";
  let pointsPerGap: number | null = null;
  if (q.answerType === "number") {
    if (q.pointsPerGap === null || !wholeBetween(q.pointsPerGap, 0, q.points)) {
      return "PENTATHLON_POINTS_INVALID";
    }
    pointsPerGap = q.pointsPerGap;
  }
  return { label, answerType: q.answerType, help, choices, points: q.points, pointsPerGap };
}

/**
 * The draft as the database stores it (trimmed, no choice nor gap where they do not apply), or
 * the first rule it breaks, with the position (1 to 5) of the question at fault.
 */
export function checkPentathlon(draft: PentathlonDraft): PentathlonDraft | Refusal {
  if (draft.questions.length !== PENTATHLON_SIZE) return { error: "PENTATHLON_INCOMPLETE" };
  const questions: PentathlonQuestion[] = [];
  for (const [i, q] of draft.questions.entries()) {
    const checked = checkQuestion(q);
    if (typeof checked === "string") return { error: checked, position: i + 1 };
    questions.push(checked);
  }
  if (!isDay(draft.opensOn)) return { error: "PENTATHLON_OPENING_INVALID" };
  return { opensOn: draft.opensOn, questions };
}
