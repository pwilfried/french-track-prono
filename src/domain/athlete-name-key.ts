/** A name without accents, case or punctuation: two athletes with the same key may be one (#1318). */
export const athleteNameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
