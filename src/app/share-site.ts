/** Where a share image sends people: the app's address, without the scheme. */
export const shareSite = () =>
  new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").host;
