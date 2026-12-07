import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getMyPlacedPredictions, getMyScoredPredictions } from "@/application/my-predictions";
import { ErrorNotice } from "@/components/error-notice";
import { CompetitionSelect } from "@/components/my-predictions/competition-select";
import { GameRail } from "@/components/my-predictions/game-rail";
import { CHIP_PARAM, myPredictionsHref } from "@/components/my-predictions/href";
import {
  PREDICTION_CHIPS,
  PredictionChips,
  type PredictionChip,
} from "@/components/my-predictions/prediction-chips";
import { PlacedList, ScoredList, ToDoList } from "@/components/my-predictions/prediction-lists";
import { buttonVariants } from "@/components/ui/button";

import { loadCompetitions } from "../competition";
import { messages } from "../messages.fr";
import { loadMyToDo, myPredictionsReader } from "../my-predictions-data";
import { readOr } from "../read-or";
import { paramText } from "../search-params";
import { getCurrentUser } from "../session";

const text = messages.myPredictions;

export const metadata: Metadata = { title: text.title };

type Search = {
  puce?: string | string[];
  competition?: string | string[];
  page?: string | string[];
};

const chipOf = (param: string | undefined): PredictionChip | undefined =>
  PREDICTION_CHIPS.find((chip) => CHIP_PARAM[chip] === param);

/**
 * « Mes pronos » (#1347), next to the game: what is left to predict, the podiums placed, the
 * podiums scored. One read for each chip; the player's own predictions only.
 */
export default async function MyPredictionsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const search = await searchParams;
  const asked = chipOf(paramText(search.puce));
  const competition = paramText(search.competition) ?? null;
  const page = Math.max(1, Number.parseInt(paramText(search.page) ?? "1", 10) || 1);
  const user = await getCurrentUser();
  if (!user) {
    const here = asked ? myPredictionsHref(asked, { competition, page }) : "/mes-pronos";
    redirect(`/connexion?next=${encodeURIComponent(here)}`);
  }

  const reader = await myPredictionsReader();
  const [toDo, placed] = await Promise.all([
    loadMyToDo(user.userId),
    readOr(
      "my placed predictions",
      getMyPlacedPredictions({ reader }).execute({ userId: user.userId }),
      null,
    ),
  ]);
  // Without a chip asked: what is left to do, else what is placed, else the points.
  const chip: PredictionChip =
    asked ?? ((toDo?.length ?? 0) > 0 ? "todo" : (placed?.length ?? 0) > 0 ? "placed" : "scored");
  const now = new Date();

  let body: React.ReactNode;
  if (chip === "todo") {
    body = toDo ? <ToDoList finals={toDo} now={now} /> : <Failed chip={chip} />;
  } else if (chip === "placed") {
    body = placed ? <PlacedList evenings={placed} now={now} /> : <Failed chip={chip} />;
  } else {
    const [scored, lists] = await Promise.all([
      readOr(
        "my scored predictions",
        getMyScoredPredictions({ reader }).execute({
          userId: user.userId,
          competitionSlug: competition,
          page,
        }),
        null,
      ),
      loadCompetitions(),
    ]);
    const competitions = [...lists.coming, ...lists.past].sort((a, b) =>
      b.startsOn.localeCompare(a.startsOn),
    );
    body = (
      <>
        {competitions.length > 1 && (
          <CompetitionSelect competitions={competitions} selected={competition} />
        )}
        {scored ? (
          <>
            <ScoredList evenings={scored.evenings} now={now} />
            {(page > 1 || scored.more) && (
              <nav className="grid grid-cols-2 gap-2">
                {page > 1 ? (
                  <Link
                    href={myPredictionsHref("scored", { competition, page: page - 1 })}
                    className={buttonVariants({ variant: "outline" })}
                  >
                    {text.scored.newer}
                  </Link>
                ) : (
                  <span />
                )}
                {scored.more && (
                  <Link
                    href={myPredictionsHref("scored", { competition, page: page + 1 })}
                    className={buttonVariants({ variant: "outline" })}
                  >
                    {text.scored.older}
                  </Link>
                )}
              </nav>
            )}
          </>
        ) : (
          <Failed chip={chip} />
        )}
      </>
    );
  }

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-5">
        <GameRail selected="mine" toDo={toDo?.length ?? null} />
        <h1 className="font-display text-2xl font-extrabold uppercase tracking-tight">
          {text.title}
        </h1>
        <PredictionChips
          selected={chip}
          counts={{
            ...(toDo ? { todo: toDo.length } : {}),
            ...(placed ? { placed: placed.reduce((n, e) => n + e.lines.length, 0) } : {}),
          }}
          hrefOf={(c) => myPredictionsHref(c, { competition })}
        />
        {body}
      </div>
    </main>
  );
}

function Failed({ chip }: { chip: PredictionChip }) {
  return <ErrorNotice retryHref={myPredictionsHref(chip)} message={text.unavailable} />;
}
