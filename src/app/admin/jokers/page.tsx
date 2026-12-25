import { UseCaseError } from "@/application/errors";
import { listJokerCatalogue, type CatalogueJoker } from "@/application/league-jokers";
import { listScoringRules } from "@/application/scoring-rules";
import { ErrorNotice } from "@/components/error-notice";
import { jokerValuesOf, VALUED_JOKERS, type ValuedJoker } from "@/domain/joker-values";
import { isPredictionJoker, type JokerGame } from "@/domain/league-jokers";
import { isManagerJoker } from "@/domain/manager-jokers";
import { createSupabaseLeagueJokerRepository, createSupabaseScoringRuleRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { rulesFromScale } from "@/domain/fun-facts";
import { loadScaleTargets } from "../bareme/targets";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { JokerForm } from "./joker-form";
import { JokerValueForm } from "./joker-value-form";

const text = messages.leagueJokers;
const GAMES: JokerGame[] = ["predictions", "manager"];

const isValued = (joker: string): joker is ValuedJoker =>
  (VALUED_JOKERS as readonly string[]).includes(joker);

/**
 * Back-office › Jokers (#1090): the catalogue of each game. The admin turns a joker on or off; a
 * new league receives the active ones, a league already created keeps its own. The value of a
 * prediction joker is set here too (#1311), for the competitions still to lock.
 */
export default async function JokersPage() {
  const { client } = await adminOnly();
  let catalogue: Record<JokerGame, CatalogueJoker[]> | "error";
  let scale: Record<string, number> = {};
  try {
    const jokers = createSupabaseLeagueJokerRepository(client);
    const list = listJokerCatalogue({ jokers });
    const [predictions, manager, rules] = await Promise.all([
      list.execute({ game: "predictions" }),
      list.execute({ game: "manager" }),
      listScoringRules({ rules: createSupabaseScoringRuleRepository(client) }).execute(),
    ]);
    catalogue = { predictions, manager };
    scale = Object.fromEntries(rules.map((r) => [r.key, r.value]));
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    catalogue = "error";
  }

  // The first competition a value saved now counts for.
  const next = catalogue === "error" ? null : ((await loadScaleTargets(client))?.next ?? null);
  const values = jokerValuesOf(scale);
  const rules = rulesFromScale(scale);

  return (
    <AdminShell title={text.adminTitle} section="jokers">
      <p className="text-sm text-muted-foreground">{text.adminSubtitle}</p>
      {catalogue === "error" ? (
        <ErrorNotice retryHref="/admin/jokers" message={messages.errors.JOKERS_UNAVAILABLE} />
      ) : (
        GAMES.map((game) => (
          <section key={game} aria-labelledby={`game-${game}`} className="flex flex-col gap-2">
            <h2 id={`game-${game}`} className="text-sm font-boldr text-muted-foreground">
              {text.adminGame[game]}
            </h2>
            {catalogue[game].length === 0 ? (
              <p className="text-sm text-muted-foreground">{text.adminEmpty}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {catalogue[game].map(({ joker, active }) => (
                  <li
                    key={joker}
                    className="flex flex-col gap-3 rounded-card border border-border bg-card p-3"
                  >
                    <JokerForm
                      game={game}
                      joker={joker}
                      name={
                        game === "predictions" && isPredictionJoker(joker)
                          ? text.name[joker]
                          : game === "manager" && isManagerJoker(joker)
                            ? messages.managerJokers.name[joker]
                            : joker
                      }
                      explain={
                        game === "predictions" && isPredictionJoker(joker)
                          ? text.explain(values)[joker]
                          : game === "manager" && isManagerJoker(joker)
                            ? messages.managerJokers.explain[joker]
                            : null
                      }
                      active={active}
                    />
                    {game === "predictions" && isValued(joker) && (
                      <JokerValueForm
                        joker={joker}
                        saved={values[joker]}
                        rules={rules}
                        next={next && { name: next.name, day: next.startsOn }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </AdminShell>
  );
}
