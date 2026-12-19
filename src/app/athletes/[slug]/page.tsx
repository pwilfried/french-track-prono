import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getAthleteSeasons } from "@/application/browse-athletes";
import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import { getAthlete } from "@/application/get-athlete";
import { AthleteSheetView, type SheetBack } from "@/components/athletes/athlete-sheet";
import type { AthleteSheet } from "@/domain/athlete";
import { athleteLevel } from "@/domain/athlete-list";
import { utcToParis } from "@/domain/competition";
import type { DisciplineFamily } from "@/domain/discipline";
import { athletesReturnPath, eventReturnPath, managerReturnPath } from "@/domain/redirect";
import {
  createPublicSupabaseClient,
  createSupabaseAthleteDirectory,
  createSupabaseAthleteReader,
} from "@/infra";

import { messages } from "../../messages.fr";
import { publicDisciplines } from "../../public-data";

async function load(slug: string) {
  try {
    return await getAthlete({
      athletes: createSupabaseAthleteReader(createPublicSupabaseClient()),
    }).execute({ slug });
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "ATHLETE_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

/** The participation block, or null when it could not be read (the rest of the page stays). */
async function loadSeasons(athleteId: string) {
  try {
    return await getAthleteSeasons({
      athletes: createSupabaseAthleteDirectory(createPublicSupabaseClient()),
    }).execute({ athleteId });
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

async function loadDisciplines() {
  try {
    return await listDisciplines({ disciplines: publicDisciplines() }).execute();
  } catch (error) {
    if (error instanceof UseCaseError) return [];
    throw error;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const athlete = await load((await params).slug);
  return athlete === "error" ? {} : { title: messages.athlete.profileOf(athlete.name) };
}

/**
 * Where the back link leads, and what it says: the page the athlete was opened from (#679): the
 * podium being built, in view (#699), a Manager page, the Athletes view (#1345); else the
 * competitions.
 */
function backOf(from: string | null): SheetBack {
  const event = eventReturnPath(from);
  if (event) return { href: `${event}#podium`, to: "podium" };
  const manager = managerReturnPath(from);
  if (manager) return { href: manager, to: "mercato" };
  const athletes = athletesReturnPath(from);
  if (athletes) return { href: athletes, to: "athletes" };
  return { href: "/competitions", to: "competitions" };
}

async function details(athlete: AthleteSheet) {
  const [participation, disciplines] = await Promise.all([
    loadSeasons(athlete.athleteId),
    loadDisciplines(),
  ]);
  const families: Record<string, DisciplineFamily> = Object.fromEntries(
    disciplines.filter((d) => athlete.disciplines.includes(d.name)).map((d) => [d.name, d.family]),
  );
  const main = athlete.disciplines[0];
  const level = athleteLevel({
    sex: athlete.gender,
    discipline: disciplines.find((d) => d.name === main) ?? null,
    pb: athlete.records.find((r) => r.discipline === main && r.kind === "pr")?.mark ?? null,
  });
  return { participation, families, level };
}

export default async function AthletePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { slug } = await params;
  const { from } = await searchParams;
  const back = backOf(typeof from === "string" ? from : null);
  const athlete = await load(slug);
  const season = Number(utcToParis(new Date().toISOString()).slice(0, 4));
  const retryHref =
    typeof from === "string"
      ? `/athletes/${slug}?from=${encodeURIComponent(from)}`
      : `/athletes/${slug}`;

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col">
        {athlete === "error" ? (
          <AthleteSheetView status="error" season={season} back={back} retryHref={retryHref} />
        ) : (
          <AthleteSheetView
            sheet={athlete}
            season={season}
            back={back}
            {...await details(athlete)}
          />
        )}
      </div>
    </main>
  );
}
