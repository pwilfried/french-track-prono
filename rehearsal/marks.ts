// Marks as a timing sheet writes them. Written here on purpose, not taken from src/domain: the
// rehearsal checks the app with its own reading of a mark.

/** "1:43.83" is 10383, "10.72" is 1072, "18,10" is 1810: hundredths; null when it is no mark. */
export function hundredths(mark: string | null | undefined): number | null {
  const read = mark?.trim().match(/^(?:(?:(\d+):)?(\d{1,2}):)?(\d+)(?:[.,](\d{1,2}))?$/);
  if (!read) return null;
  const [, h, min, whole, cents] = read;
  const seconds = Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(whole);
  return seconds * 100 + Number((cents ?? "").padEnd(2, "0"));
}

/** The other way round: a time from one minute up is written with its minutes ("1:43.83"). */
export function writeMark(value: number, unit: "time" | "distance"): string {
  const cents = String(value % 100).padStart(2, "0");
  const whole = Math.floor(value / 100);
  if (unit === "distance" || whole < 60) return `${whole}.${cents}`;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${cents}`;
}
