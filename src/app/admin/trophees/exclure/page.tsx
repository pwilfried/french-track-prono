import Link from "next/link";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  EXCLUSION_REASONS,
  prepareRankingExclusion,
  type ExclusionPlan,
} from "@/application/ranking-exclusions";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { Check } from "@/components/game/icons";
import { Podium } from "@/components/game/podium";
import { SECTION_TITLE } from "@/components/game/section-title";
import { seasonName } from "@/domain/season";
import {
  createSupabaseRankingExclusionRepository,
  createSupabaseRankingRepository,
  createSupabaseTrophyRepository,
} from "@/infra";
import { cn } from "@/lib/utils";

import { currentSeason } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { excludeAction, undoExclusionAction } from "../exclusion-actions";
import { moderationHref } from "../../joueurs/list-state";

const text = messages.adminExclusion;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CARD = "flex flex-col gap-2 rounded-card border border-border bg-card p-3";

type Search = {
  joueur?: string;
  ligue?: string;
  lies?: string;
  fait?: string;
  n?: string;
  saison?: string;
  annule?: string;
  erreur?: string;
  /** « fiche »: opened from the player's file (#1324), where « Retour » leads. */
  retour?: string;
};

/** The address of the page with these choices. */
const hrefOf = (search: Search, change: Partial<Search>) => {
  const query = new URLSearchParams();
  for (const name of ["joueur", "ligue", "lies", "retour"] as const) {
    const value = name in change ? change[name] : search[name];
    if (value) query.set(name, value);
  }
  return `/admin/trophees/exclure?${query}`;
};

/**
 * « Exclure d'un classement » (#1316, mock-up boards/1315/Exclure): the signals that flagged the
 * player, the ranking chosen, the linked accounts, the reason in one tap and the podium before
 * and after; no confirmation, the result comes with « Annuler ».
 */
export default async function ExcludeFromRankingPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const userId = search.joueur && UUID.test(search.joueur) ? search.joueur : null;
  const back =
    userId && search.retour === "fiche"
      ? {
          href: moderationHref(userId),
          label: messages.adminPlayers.file.backTo,
        }
      : { href: "/admin/trophees", label: text.back };

  if (search.fait && UUID.test(search.fait)) {
    const n = Math.max(1, Number(search.n) || 1);
    return (
      <AdminShell title={text.title} back={back} section="trophies">
        <section role="status" className={cn(CARD, "border-2 border-game-gold-stroke")}>
          <p className="font-bold">{text.done(n)}</p>
          <p className="text-sm text-muted-foreground">{text.doneNote}</p>
          <form action={undoExclusionAction}>
            <input type="hidden" name="fait" value={search.fait} />
            <input type="hidden" name="saison" value={search.saison ?? ""} />
            <input type="hidden" name="joueur" value={search.joueur ?? ""} />
            <input type="hidden" name="ligue" value={search.ligue ?? ""} />
            <input type="hidden" name="lies" value={search.lies ?? ""} />
            <input type="hidden" name="retour" value={search.retour ?? ""} />
            <SubmitButton pendingLabel={text.undoing} variant="outline">
              {text.undo}
            </SubmitButton>
          </form>
        </section>
      </AdminShell>
    );
  }

  const season = await currentSeason();
  let plan: ExclusionPlan | ErrorCode;
  if (!userId) {
    plan = "RANKING_EXCLUSION_INVALID";
  } else {
    try {
      plan = await prepareRankingExclusion({
        exclusions: createSupabaseRankingExclusionRepository(client),
        trophies: createSupabaseTrophyRepository(client),
        ranking: createSupabaseRankingRepository(client),
      }).execute({
        season,
        userId,
        leagueId:
          search.ligue === "general"
            ? null
            : search.ligue && UUID.test(search.ligue)
              ? search.ligue
              : undefined,
        linked: search.lies !== "0",
      });
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      plan = error.code;
    }
  }

  return (
    <AdminShell
      title={text.title}
      back={back}
      section="trophies"
      kicker={typeof plan === "string" ? undefined : plan.pseudo}
    >
      {search.annule && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {search.annule === "1" ? text.undone : text.undoFailed}
        </p>
      )}
      {search.erreur && search.erreur in messages.errors && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[search.erreur as ErrorCode]}
        </p>
      )}
      {typeof plan === "string" ? (
        <ErrorNotice retryHref="/admin/trophees" message={messages.errors[plan]} />
      ) : (
        <ExclusionForm plan={plan} season={season} search={search} />
      )}
    </AdminShell>
  );
}

function ExclusionForm({
  plan,
  season,
  search,
}: {
  plan: ExclusionPlan;
  season: number;
  search: Search;
}) {
  const { flag, preview } = plan;
  const ids = plan.excluded.map((p) => p.userId);
  const others = flag?.players.filter((p) => p.userId !== ids[0]).map((p) => p.pseudo) ?? [];
  const linkedIn = search.lies !== "0";
  const excludedRanks = preview.excludedRanks.flatMap((r) => (r.rank ? [r.rank] : []));
  const changes = excludedRanks.some((rank) => rank <= 3);
  const entrants = preview.after.filter((p) => p.rankBefore > 3);
  const linkedEnters =
    !linkedIn && entrants.some((p) => plan.linked.some((l) => l.userId === p.userId));
  const rankingKey = (leagueId: string | null) => leagueId ?? "general";

  return (
    <>
      {flag && (
        <section aria-labelledby="why" className={CARD}>
          <h2 id="why" className={SECTION_TITLE}>
            {text.whyTitle}
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>{text.whySame(others, flag.sameEvents, flag.events)}</li>
            {flag.sameDay && <li>{text.whySameDay(flag.players.length)}</li>}
          </ul>
          <p className="text-xs text-muted-foreground">{text.whyNote}</p>
        </section>
      )}

      <section aria-labelledby="ranking" className="flex flex-col gap-2">
        <h2 id="ranking" className={SECTION_TITLE}>
          {text.rankingTitle}
        </h2>
        <ul className="flex flex-col gap-2">
          {plan.choices.map((choice) => {
            const on = choice.leagueId === plan.chosen.leagueId;
            return (
              <li key={rankingKey(choice.leagueId)}>
                <Link
                  href={hrefOf(search, { ligue: rankingKey(choice.leagueId) })}
                  aria-current={on ? "true" : undefined}
                  className={cn(
                    "flex min-h-12 items-center gap-3 rounded-xl border bg-card px-3 py-2",
                    on ? "border-2 border-game-gold" : "border-border",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-5 shrink-0 rounded-full",
                      on ? "border-[6px] border-game-gold" : "border-2 border-border",
                    )}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-bold break-words">
                      {text.choice(
                        choice.leagueId ? choice.name : text.general,
                        seasonName(season),
                      )}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {text.choiceHint(choice.rank, choice.players)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {plan.linked.length > 0 && (
        <Link
          href={hrefOf(search, { lies: linkedIn ? "0" : "1" })}
          role="checkbox"
          aria-checked={linkedIn}
          className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold"
        >
          <span
            aria-hidden
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-md border-2 font-black",
              linkedIn
                ? "border-game-gold bg-game-gold text-game-night"
                : "border-border text-transparent",
            )}
          >
            <Check />
          </span>
          {text.linked(plan.linked.map((p) => p.pseudo))}
        </Link>
      )}

      <form action={excludeAction} className="flex flex-col gap-4">
        <input type="hidden" name="joueur" value={ids[0]} />
        <input type="hidden" name="ligue" value={rankingKey(plan.chosen.leagueId)} />
        <input type="hidden" name="lies" value={linkedIn ? "1" : "0"} />
        <input type="hidden" name="retour" value={search.retour ?? ""} />
        <input type="hidden" name="saison" value={season} />
        <input type="hidden" name="comptes" value={ids.join(",")} />
        <fieldset className="flex flex-col gap-2">
          <legend className={cn(SECTION_TITLE, "mb-2")}>{text.reasonTitle}</legend>
          <div className="flex flex-wrap gap-2">
            {EXCLUSION_REASONS.map((reason, i) => (
              <label
                key={reason}
                className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border px-4 font-semibold has-[:checked]:border-game-gold has-[:checked]:bg-game-gold has-[:checked]:text-game-night has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-game-gold"
              >
                <input
                  type="radio"
                  name="motif"
                  value={reason}
                  defaultChecked={i === 0}
                  className="sr-only"
                />
                {text.reason[reason]}
              </label>
            ))}
          </div>
        </fieldset>

        <section aria-labelledby="podium-title" className={CARD}>
          <h2 id="podium-title" className={SECTION_TITLE}>
            {text.podiumTitle}
          </h2>
          {preview.after.length === 0 ? (
            <p className="text-sm">{text.noPoints}</p>
          ) : (
            <Podium
              label={text.podium}
              steps={preview.after.map((p) => ({
                key: p.userId,
                rank: p.rank,
                name: plan.pseudos[p.userId] ?? "",
                score: p.rankBefore === p.rank ? text.unchanged : text.was(p.rankBefore),
              }))}
            />
          )}
          <p className="text-sm">
            {changes
              ? text.hintChange(
                  excludedRanks,
                  entrants.map((p) => p.rankBefore),
                )
              : text.hintNoChange(ids.length)}
            {linkedEnters && ` ${text.hintLinked}`}
          </p>
        </section>

        <SubmitButton pendingLabel={text.going} variant="game">
          {text.go(ids.length)}
        </SubmitButton>
        <p className="text-xs text-muted-foreground">{text.goNote}</p>
      </form>
    </>
  );
}
