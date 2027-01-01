/** As private.pseudo_key(): capitals, accents and separators do not make another pseudo. */
export const pseudoKey = (pseudo: string) =>
  pseudo
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase() || pseudo.replace(/\s/g, "");
