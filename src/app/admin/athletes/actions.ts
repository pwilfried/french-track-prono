"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  deleteAthlete,
  importAthletes,
  mergeAthlete,
  previewAthleteImport,
} from "@/application/athlete-cleanup";
import {
  applyProposedPrices,
  linkSafeWikidata,
  reviewDuplicate,
  takeDeducedDisciplines,
  undoDeducedDisciplines,
  undoProposedPrices,
  undoSafeWikidataLinks,
} from "@/application/athlete-quality";
import { listDisciplines } from "@/application/disciplines";
import {
  createAthlete,
  editAthlete,
  editAthleteDiscipline,
  linkAthleteToWikidata,
  linkAthleteToWorldAthletics,
  markAthleteAbsentFromWikidata,
  markAthleteAbsentFromWorldAthletics,
  removeAthleteVariant,
  setAthleteManagerProfile,
  setAthletePrice,
  settleRecordGap,
  unlinkAthleteFromWikidata,
  unlinkAthleteFromWorldAthletics,
} from "@/application/edit-athlete";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { setAthleteRecord } from "@/application/set-athlete-record";
import type { AthleteImportLine } from "@/domain/athlete-import";
import { createSupabaseAthleteAdminRepository, createSupabaseDisciplineRepository } from "@/infra";

import { formText } from "../../form-data";
import { pricingInput } from "./pricing-input";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";

/**
 * Runs one change, then comes back to the athlete page (or to `back`) with "saved" (or `saved`)
 * or the error code.
 */
async function change(
  data: FormData,
  run: (client: Awaited<ReturnType<typeof adminOnly>>["client"]) => Promise<void>,
  stale?: "athlete",
  back?: string,
  saved = "enregistre=1",
) {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  let outcome = saved;
  try {
    await run(client);
    if (stale) publicDataChanged(stale);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    outcome = `erreur=${error.code}`;
  }
  revalidatePath(`/athletes/${slug}`);
  revalidatePath("/admin/athletes");
  redirect(`${back ?? `/admin/athletes/${slug}`}?${outcome}`);
}

export async function editAthleteAction(data: FormData) {
  await change(
    data,
    (client) =>
      editAthlete({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
        athleteId: formText(data, "athleteId"),
        name: formText(data, "name"),
        countryCode: formText(data, "countryCode"),
        gender: formText(data, "gender"),
      }),
    // The podiums of the cached event lists show the athlete's name and country (#1070).
    "athlete",
  );
}

export async function editDisciplineAction(data: FormData) {
  const action = formText(data, "action");
  await change(data, (client) =>
    editAthleteDiscipline({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      athleteId: formText(data, "athleteId"),
      discipline: formText(data, "discipline"),
      action: action === "main" || action === "remove" ? action : "add",
    }),
  );
}

/** Forgets another spelling of the name, linked to the wrong athlete (#3344). */
export async function removeVariantAction(data: FormData) {
  await change(data, (client) =>
    removeAthleteVariant({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      athleteId: formText(data, "athleteId"),
      name: formText(data, "variant"),
    }),
  );
}

export async function setPriceAction(data: FormData) {
  await change(data, (client) =>
    setAthletePrice({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      athleteId: formText(data, "athleteId"),
      price: formText(data, "price"),
    }),
  );
}

export async function setManagerProfileAction(data: FormData) {
  await change(data, (client) =>
    setAthleteManagerProfile({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      athleteId: formText(data, "athleteId"),
      condition: formText(data, "condition"),
    }),
  );
}

export async function setRecordAction(data: FormData) {
  await change(data, async (client) => {
    const disciplines = await listDisciplines({
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute();
    const discipline = disciplines.find((d) => d.name === formText(data, "discipline"));
    if (!discipline) throw new UseCaseError("DISCIPLINE_NOT_FOUND");
    const useCase = setAthleteRecord({ athletes: createSupabaseAthleteAdminRepository(client) });
    for (const kind of ["pr", "sb"] as const) {
      await useCase.execute({
        athleteId: formText(data, "athleteId"),
        discipline,
        kind,
        mark: formText(data, `${kind}Mark`),
        date: formText(data, `${kind}Date`),
      });
    }
  });
}

/**
 * Keeps, takes or undoes a gap between a manual record and a source (#1319). Comes back with the
 * choice, for the message and its « Annuler ».
 */
export async function settleRecordGapAction(data: FormData) {
  const discipline = formText(data, "discipline");
  const kind = formText(data, "kind");
  const choice = formText(data, "choice");
  await change(
    data,
    (client) =>
      settleRecordGap({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
        athleteId: formText(data, "athleteId"),
        discipline,
        kind,
        choice,
      }),
    // Taking the value read changes the PB the athlete page shows.
    "athlete",
    undefined,
    new URLSearchParams({ ecart: choice, discipline, kind }).toString(),
  );
}

/** Links an athlete to a candidate; comes back to the list when it started there. */
export async function linkWikidataAction(data: FormData) {
  await change(
    data,
    (client) =>
      linkAthleteToWikidata({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
        athleteId: formText(data, "athleteId"),
        wikidataId: formText(data, "wikidataId"),
      }),
    undefined,
    backToList(data),
  );
}

export async function markAbsentFromWikidataAction(data: FormData) {
  await change(
    data,
    (client) =>
      markAthleteAbsentFromWikidata({
        athletes: createSupabaseAthleteAdminRepository(client),
      }).execute({ athleteId: formText(data, "athleteId") }),
    undefined,
    backToList(data),
  );
}

export async function unlinkWikidataAction(data: FormData) {
  await change(data, (client) =>
    unlinkAthleteFromWikidata({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      athleteId: formText(data, "athleteId"),
    }),
  );
}

/** Links an athlete to a World Athletics page (chosen, or typed as its address or number). */
export async function linkWorldAthleticsAction(data: FormData) {
  await change(
    data,
    (client) =>
      linkAthleteToWorldAthletics({
        athletes: createSupabaseAthleteAdminRepository(client),
      }).execute({
        athleteId: formText(data, "athleteId"),
        worldAthleticsId: formText(data, "worldAthleticsId").slice(0, 300),
      }),
    // Linking to another page takes away the records of the previous one.
    "athlete",
    backToList(data),
  );
}

export async function markAbsentFromWorldAthleticsAction(data: FormData) {
  await change(
    data,
    (client) =>
      markAthleteAbsentFromWorldAthletics({
        athletes: createSupabaseAthleteAdminRepository(client),
      }).execute({ athleteId: formText(data, "athleteId") }),
    "athlete",
    backToList(data),
  );
}

export async function unlinkWorldAthleticsAction(data: FormData) {
  await change(
    data,
    (client) =>
      unlinkAthleteFromWorldAthletics({
        athletes: createSupabaseAthleteAdminRepository(client),
      }).execute({ athleteId: formText(data, "athleteId") }),
    // The records read on the page go with the link.
    "athlete",
  );
}

/** The forms of the "to link" list say so: the admin stays where they were. */
const backToList = (data: FormData) =>
  formText(data, "from") === "list" ? "/admin/athletes" : undefined;

export async function createAthleteAction(data: FormData) {
  const { client } = await adminOnly();
  let target: string;
  try {
    const slug = await createAthlete({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({
      name: formText(data, "name"),
      countryCode: formText(data, "countryCode"),
      gender: formText(data, "gender"),
      discipline: formText(data, "discipline"),
    });
    target = `/admin/athletes/${slug}?enregistre=1`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

/** Longest paste read: 500 lines of athletes fit with room to spare. */
const MAX_PASTE = 100_000;

type Outcome<T> = T | { error: ErrorCode };

async function pasteRun<T>(
  run: (ports: {
    client: Awaited<ReturnType<typeof adminOnly>>["client"];
    disciplines: Awaited<ReturnType<ReturnType<typeof listDisciplines>["execute"]>>;
  }) => Promise<T>,
): Promise<Outcome<T>> {
  const { client } = await adminOnly();
  try {
    const disciplines = await listDisciplines({
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute();
    return await run({ client, disciplines });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return { error: error.code };
  }
}

/** The report of a pasted list of athletes (#1214): nothing is created yet. */
export async function previewAthletesAction(
  text: string,
): Promise<Outcome<{ lines: AthleteImportLine[] }>> {
  return pasteRun(async ({ client, disciplines }) => ({
    lines: await previewAthleteImport({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ text: String(text).slice(0, MAX_PASTE), disciplines }),
  }));
}

/** Creates the lines of the paste the admin kept; the paste is checked again first. */
export async function importAthletesAction(
  text: string,
  create: number[],
): Promise<Outcome<{ created: number }>> {
  const outcome = await pasteRun(async ({ client, disciplines }) => ({
    created: await importAthletes({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({
      text: String(text).slice(0, MAX_PASTE),
      create: Array.isArray(create) ? create.filter(Number.isInteger).slice(0, 500) : [],
      disciplines,
    }),
  }));
  if ("created" in outcome) {
    revalidatePath("/admin/athletes");
    publicDataChanged("athlete");
  }
  return outcome;
}

/** Merges the athlete of the page into the one kept, then opens the athlete kept. */
export async function mergeAthleteAction(data: FormData) {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  let target: string;
  try {
    const kept = await mergeAthlete({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ fromId: formText(data, "athleteId"), intoId: formText(data, "intoId") });
    publicDataChanged("athlete");
    revalidatePath(`/athletes/${kept}`);
    target = `/admin/athletes/${kept}?fusionne=1`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes/${slug}?erreur=${error.code}`;
  }
  revalidatePath(`/athletes/${slug}`);
  revalidatePath("/admin/athletes");
  redirect(target);
}

/** Deletes an athlete never used, then comes back to the list. */
export async function deleteAthleteAction(data: FormData) {
  const { client } = await adminOnly();
  const slug = formText(data, "slug");
  let target = "/admin/athletes?supprime=1";
  try {
    await deleteAthlete({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      athleteId: formText(data, "athleteId"),
    });
    publicDataChanged("athlete");
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes/${slug}?erreur=${error.code}`;
  }
  revalidatePath(`/athletes/${slug}`);
  revalidatePath("/admin/athletes");
  redirect(target);
}

/** "Pas un doublon" (or its undo): the pair is not offered again; back to the list. */
export async function reviewDuplicateAction(data: FormData) {
  const { client } = await adminOnly();
  const aId = formText(data, "aId");
  const bId = formText(data, "bId");
  const undo = formText(data, "undo") === "1";
  let target = undo ? "/admin/athletes" : `/admin/athletes?pasdoublon=${aId}_${bId}`;
  try {
    await reviewDuplicate({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
      aId,
      bId,
      undo,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

const BATCH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * "Prendre les n disciplines déduites" (#1318): the server works the proposals out again, writes
 * them, and comes back with the batch so that "Annuler" can take it back.
 */
export async function takeDeducedDisciplinesAction() {
  const { client } = await adminOnly();
  let target = "/admin/athletes?qualite=no_discipline";
  try {
    const { batch, applied } = await takeDeducedDisciplines({
      athletes: createSupabaseAthleteAdminRepository(client),
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute();
    target = `${target}&ajoutees=${applied}${batch ? `&lot=${batch}` : ""}`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

export async function undoDeducedDisciplinesAction(data: FormData) {
  const { client } = await adminOnly();
  const batch = formText(data, "batch");
  let target = "/admin/athletes?qualite=no_discipline&annule=1";
  try {
    if (!BATCH.test(batch)) throw new UseCaseError("ATHLETES_UNAVAILABLE");
    await undoDeducedDisciplines({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({
      batch,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

/**
 * "Appliquer les n prix proposés" (#2010): the server works the prices out again, writes them to
 * athletes without one, and comes back with the batch so that "Annuler" can take it back.
 */
export async function applyProposedPricesAction() {
  const { client } = await adminOnly();
  let target = "/admin/athletes?qualite=no_price";
  try {
    const input = await pricingInput(client);
    if (!input) throw new UseCaseError("MANAGER_RULES_UNAVAILABLE");
    const { batch, applied } = await applyProposedPrices({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute(input);
    target = `${target}&prixok=${applied}${batch ? `&lotprix=${batch}` : ""}`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

/**
 * "Relier les n liens sûrs" (#2009): the server works the links out again, writes them, and comes
 * back with the batch so that "Annuler" can take it back.
 */
export async function linkSafeWikidataAction() {
  const { client } = await adminOnly();
  let target = "/admin/athletes?qualite=to_link";
  try {
    const { batch, applied } = await linkSafeWikidata({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute();
    target = `${target}&reliees=${applied}${batch ? `&lotliens=${batch}` : ""}`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

export async function undoProposedPricesAction(data: FormData) {
  const { client } = await adminOnly();
  const batch = formText(data, "batch");
  let target = "/admin/athletes?qualite=no_price&prixannule=1";
  try {
    if (!BATCH.test(batch)) throw new UseCaseError("ATHLETES_UNAVAILABLE");
    await undoProposedPrices({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ batch });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}

export async function undoSafeWikidataLinksAction(data: FormData) {
  const { client } = await adminOnly();
  const batch = formText(data, "batch");
  let target = "/admin/athletes?qualite=to_link&liensannules=1";
  try {
    if (!BATCH.test(batch)) throw new UseCaseError("ATHLETES_UNAVAILABLE");
    await undoSafeWikidataLinks({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ batch });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/athletes?erreur=${error.code}`;
  }
  revalidatePath("/admin/athletes");
  redirect(target);
}
