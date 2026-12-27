import { SCALE_KEYS, type ScaleChange, type ScaleValue } from "@/domain/scale";

/**
 * The values the admin is changing, kept in the address (`?perfect_podium=4`): the review reads
 * them, and « Retour » or a reload finds them again.
 */
export const draftQuery = (changes: readonly ScaleChange[]): string =>
  new URLSearchParams(changes.map((c) => [c.key, String(c.after)])).toString();

/** The values an address holds, not checked yet (`scaleChanges` leaves the invalid ones out). */
export const draftValues = (params: { get(name: string): string | null }): ScaleValue[] =>
  SCALE_KEYS.flatMap((key) => {
    const value = params.get(key)?.trim();
    return value ? [{ key, value: Number(value) }] : [];
  });
