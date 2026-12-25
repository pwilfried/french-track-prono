import Link from "next/link";
import { notFound } from "next/navigation";

import { JokerCutPanel } from "@/components/admin/joker-cut";
import { JokerFigures } from "@/components/admin/joker-board";
import { ErrorNotice } from "@/components/error-notice";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { JokerCard } from "@/components/game/joker-card";
import { SECTION_TITLE } from "@/components/game/section-title";
import { rulesFromScale } from "@/domain/fun-facts";
import { isValuedJoker, jokerValuesOf } from "@/domain/joker-values";

import { messages } from "../../../../messages.fr";
import { loadScaleTargets } from "../../../bareme/targets";
import { AdminShell } from "../../../competitions/admin-shell";
import { adminOnly } from "../../../guard";
import {
  cancelJokerCutAction,
  cutJokerAction,
  finishJokerCutAction,
  restoreJokerAction,
} from "../../actions";
import { boardHref, gameOfSlug } from "../../cards";
import { JokerValueForm } from "../../joker-value-form";
import { loadJokers } from "../../load";
import { RemoveJoker } from "../../remove-joker";

const text = messages.leagueJokers;

/**
 * The page of a joker (#1312, boards/1310 `Joker`): its card and its whole rule, its figures of
 * the season, its value when it has one (#1311, #2377), its emergency stop (#2378), always at the
 * same place so that what happens shows where the admin tapped, the leagues that have it.
 */
export default async function JokerPage({
  params,
}: {
  params: Promise<{ game: string; joker: string }>;
}) {
  const { client } = await adminOnly();
  const { game: slug, joker } = await params;
  const game = gameOfSlug(slug);
  if (!game) notFound();
  const back = { href: boardHref(game), label: text.adminBoard.back };

  const jokers = await loadJokers(client, game);
  if (!jokers) {
    return (
      <AdminShell title={text.adminTitle} section="jokers" back={back}>
        <ErrorNotice
          retryHref={`/admin/jokers/${slug}/${joker}`}
          message={messages.errors.JOKERS_UNAVAILABLE}
        />
      </AdminShell>
    );
  }
  const card = [...jokers.on, ...jokers.off, ...jokers.stopped].find((c) => c.joker === joker);
  if (!card) notFound();
  const active = jokers.on.includes(card);
  const stopped = card.cut?.done === true;
  const valued = isValuedJoker(joker) ? joker : null;
  // The first competition a value saved now counts for.
  const next = valued ? ((await loadScaleTargets(client))?.next ?? null) : null;

  return (
    <AdminShell title={card.name} section="jokers" back={back}>
      <div className="flex items-start gap-4">
        <JokerCard
          name={card.name}
          number={card.number}
          total={card.total}
          art={card.art}
          className="w-24 shrink-0"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-sm font-bold">
            {stopped
              ? text.adminCut.stoppedBadge
              : active
                ? text.adminBoard.leagues(card.stats.leagues)
                : text.adminBoard.off}
          </p>
          <p className="text-sm text-muted-foreground">{card.explain ?? text.adminBoard.unknown}</p>
        </div>
      </div>

      <section aria-labelledby="joker-figures" className="flex flex-col gap-2">
        <h2 id="joker-figures" className={SECTION_TITLE}>
          {text.adminBoard.figures}
        </h2>
        <JokerFigures stats={card.stats} />
      </section>

      {valued && (
        <section aria-labelledby="joker-value" className="flex flex-col gap-2">
          <h2 id="joker-value" className={SECTION_TITLE}>
            {text.adminBoard.value}
          </h2>
          <JokerValueForm
            joker={valued}
            name={card.name}
            saved={jokerValuesOf(jokers.scale)[valued]}
            rules={rulesFromScale(jokers.scale)}
            next={next && { name: next.name, day: next.startsOn }}
          />
        </section>
      )}

      {(active || card.cut) && (
        <JokerCutPanel
          name={card.name}
          leagues={card.stats.leagues}
          cut={card.cut}
          onCut={cutJokerAction.bind(null, game, joker)}
          onCancel={cancelJokerCutAction}
          onFinish={finishJokerCutAction}
          onRestore={restoreJokerAction.bind(null, game, joker)}
        />
      )}

      {!card.cut && (
        <section aria-labelledby="joker-leagues" className="flex flex-col gap-2">
          <h2 id="joker-leagues" className={SECTION_TITLE}>
            {text.adminBoard.inLeagues}
          </h2>
          <div className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5">
            {active ? (
              <>
                <p className="text-sm">{text.adminBoard.choice}</p>
                <p className="text-sm text-muted-foreground">{text.adminBoard.removeHelp}</p>
                <RemoveJoker game={game} joker={card.joker} name={card.name} />
              </>
            ) : (
              <>
                <p className="text-sm">{text.adminBoard.offHelp}</p>
                <Link href={back.href} className={GAME_OUTLINE_BUTTON}>
                  {text.adminBoard.toList}
                </Link>
              </>
            )}
          </div>
        </section>
      )}
    </AdminShell>
  );
}
