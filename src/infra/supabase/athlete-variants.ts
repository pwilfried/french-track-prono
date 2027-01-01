/** The spellings kept for an athlete (readable by an admin only), left out when there is none. */
export const variantsOf = (row: { athlete_name_variants: { name: string }[] }) =>
  row.athlete_name_variants.length > 0
    ? { variants: row.athlete_name_variants.map((v) => v.name) }
    : {};
