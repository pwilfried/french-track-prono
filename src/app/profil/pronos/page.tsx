import { permanentRedirect } from "next/navigation";

import { myPredictionsHref } from "@/components/my-predictions/href";

import { paramText } from "../../search-params";

/** « Tous mes pronos » (#387) moved into « Mes pronos » › « Corrigés » (#1347), competition kept. */
export default async function OldMyPredictionsPage({
  searchParams,
}: {
  searchParams: Promise<{ competition?: string | string[] }>;
}) {
  const competition = paramText((await searchParams).competition) ?? null;
  permanentRedirect(myPredictionsHref("scored", { competition }));
}
