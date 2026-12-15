import type { MyBidsView } from "@/application/manager-bids";
import type { ManagerRoundReveal } from "@/application/manager-reveal";
import type { managerRoundStatus } from "@/application/manager-round-status";
import { messages } from "@/app/messages.fr";
import { RoundStatusList } from "@/components/manager/round-status";
import { CountdownBadge } from "@/components/countdown/countdown-badge";
import { ChipStatus } from "@/components/ui/chip-status";
import { SECTION_TITLE } from "@/components/game/section-title";
import { Check, Circle, Lock } from "@/components/game/icons";
import { Singlet } from "@/components/game/singlet";
import { Animal } from "@/components/band/animal";
import { managerFamilyAnimal } from "@/domain/manager-band";
import type { TeamBuild } from "@/domain/manager-build";
import { cn } from "@/lib/utils";

import { CloseMineForm } from "./close-mine-form";
import { FinishRoundForm } from "./finish-round-form";

const text = messages.catalogue;

/** One line of a list: an athlete's name and an amount of credits, with an optional note. */
function Line({ name, amount, note }: { name: string; amount: number; note?: string }) {
  return (
    <li className="flex justify-between gap-3 py-1.5">
      <span className="min-w-0 break-words font-semibold">
        {name}
        {note && <span className="font-normal text-muted-foreground">, {note}</span>}
      </span>
      <span className="shrink-0 font-game font-bold tabular-nums">{text.price(amount)}</span>
    </li>
  );
}

/** A titled list of the panel (athletes won, bids), with its count and its empty line. */
function Group({
  id,
  title,
  empty,
  lines,
}: {
  id: string;
  title: string;
  empty: string;
  lines: { athleteId: string; name: string; amount: number; note?: string }[];
}) {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3">
      <div className="flex items-center gap-2">
        <h3 id={id} className="text-sm font-bold">
          {title}
        </h3>
        <ChipStatus>{lines.length}</ChipStatus>
      </div>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul aria-labelledby={id} className="flex flex-col divide-y divide-border text-sm">
          {lines.map((l) => (
            <Line key={l.athleteId} name={l.name} amount={l.amount} note={l.note} />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * « Résultat du tour » (#1606): the player's bids of the last closed round, each « gagnée » or
 * « perdue ». Shown only from the close of a round: while one is open, no state of the bids of
 * the others is read anywhere.
 */
function ClosedRound({ reveal }: { reveal: ManagerRoundReveal }) {
  const closed = text.closedRound;
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3">
      <h3 id="closed-round" className="text-sm font-bold">
        {closed.title(reveal.round)}
      </h3>
      <ul aria-labelledby="closed-round" className="flex flex-col divide-y divide-border text-sm">
        {reveal.cards.map((c) => (
          <li
            key={c.athleteId}
            aria-label={closed.line(c.name, c.won)}
            className="flex justify-between gap-3 py-1.5"
          >
            <span className="min-w-0 break-words font-semibold">{c.name}</span>
            <span className="shrink-0 text-right">
              <span
                className={cn("font-bold", c.won ? "text-success-text" : "text-muted-foreground")}
              >
                {c.won ? closed.won : closed.lost}
              </span>
              <span className="ml-2 font-game tabular-nums">
                {text.price(c.won ? c.amount : (c.winner?.amount ?? c.amount))}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One of the three tiles of the budget: label over a big figure. */
function Tile({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-0.5 rounded-xl px-2.5 py-2",
        strong ? "bg-primary/10" : "bg-muted",
      )}
    >
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="font-game text-xl font-black leading-tight tabular-nums">
        {text.price(value)}
      </dd>
    </div>
  );
}

/** « Ton équipe se monte » (#1483): the four families with their animal, count and minimum. */
function TeamGrows({ build }: { build: TeamBuild }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-sm font-bold">{text.teamGrows}</h3>
      <ul className="grid grid-cols-2 gap-2">
        {build.families.map((f) => (
          <li
            key={f.family}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold",
              f.done ? "bg-success-soft text-success-ink" : "bg-muted",
            )}
          >
            <Animal kind={managerFamilyAnimal(f.family)} className="size-8" />
            <span className="flex min-w-0 flex-col">
              <span className="break-words">{text.families[f.family]}</span>
              <span className="flex items-center gap-1 font-game tabular-nums">
                {f.done ? <Check className="size-4" /> : <Circle className="size-4" />}
                {text.familyMin(f.have, f.need)}
                <span className="sr-only">, {f.done ? text.familyOk : text.familyTodo}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** « Déjà signés » (#1483): the athletes won, a singlet each in the colours of their country. */
function Signed({ team }: { team: MyBidsView["team"] }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center gap-2">
        <h3 id="my-team" className="text-sm font-bold">
          {text.signed}
        </h3>
        <ChipStatus>{team.length}</ChipStatus>
      </div>
      {team.length === 0 ? (
        <p className="text-sm text-muted-foreground">{text.noTeam}</p>
      ) : (
        <ul aria-labelledby="my-team" className="grid grid-cols-3 gap-2 text-center">
          {team.map((a) => (
            <li key={a.athleteId} className="flex min-w-0 flex-col items-center gap-1">
              <Singlet country={a.countryCode} size={44} />
              <span className="line-clamp-2 break-words text-xs font-semibold leading-tight">
                {a.name}
              </span>
              <span className="font-game text-sm font-bold tabular-nums">
                {text.price(a.amount)}
              </span>
              <span className="sr-only">{text.wonIn(a.round)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const share = (part: number, whole: number) => `${whole > 0 ? (100 * part) / whole : 0}%`;

/**
 * What the player can still bid, big, with a bar of the budget split into spent, reserved and
 * left; the time left in the round; then the athletes won and the bids (#422, #423, #503). Once
 * the mercato is closed, a notice. During a round, « J'ai fini ce tour », then who is still awaited
 * (#1084) and who finished the round (#1168); « J'ai fini mon mercato », disabled with what is
 * missing (`blocked`) while the team is not compliant, then « Ton mercato est terminé » (#1166).
 */
export function MyBidsPanel({
  leagueId,
  bids,
  blocked = null,
  status,
  build = null,
  need = null,
  lastRound = null,
}: {
  leagueId: string;
  bids: MyBidsView;
  /** Why the player cannot close their mercato yet: what their team misses (#1166). */
  blocked?: string | null;
  /** Who finished the open round and who the league waits for (#1168). */
  status?: ReturnType<typeof managerRoundStatus>;
  /** The team under construction, for « Ton équipe se monte » (#1483). */
  build?: TeamBuild | null;
  /** What the team still needs, in one sentence (#1483). */
  need?: string | null;
  /** The player's bids of the last closed round, with whether each won (#1606). */
  lastRound?: ManagerRoundReveal | null;
}) {
  const active = bids.mercatoOpen && !bids.mercatoDone;
  return (
    <section
      aria-labelledby="my-budget"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-budget" className={SECTION_TITLE}>
          {text.budgetTitle}
        </h2>
        {bids.roundEndsAt && (
          <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            {text.roundEndsIn}
            <CountdownBadge lockAt={bids.roundEndsAt} compact />
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <dl className="flex flex-col">
          <dt className="text-sm font-semibold text-muted-foreground">{text.left}</dt>
          <dd className="font-game text-3xl font-black leading-tight tabular-nums">
            {text.price(bids.available)}
          </dd>
        </dl>
        <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-success">
          <span className="bg-secondary" style={{ width: share(bids.spent, bids.budget) }} />
          <span className="bg-primary" style={{ width: share(bids.reserved, bids.budget) }} />
        </div>
        <dl className="grid grid-cols-3 gap-2">
          <Tile label={text.tiles.left} value={bids.available} strong />
          <Tile label={text.tiles.reserved} value={bids.reserved} />
          <Tile label={text.tiles.spent} value={bids.spent} />
        </dl>
        {need && active && <p className="text-sm font-semibold">{need}</p>}
      </div>
      {bids.mercatoClosed && (
        <p role="status" className="rounded-xl bg-muted p-3 text-sm font-semibold">
          {text.mercatoOver}
        </p>
      )}
      {bids.mercatoOpen && bids.mercatoDone && (
        <p
          role="status"
          className="rounded-xl bg-success/15 p-3 text-sm font-semibold text-success-text"
        >
          {text.mercatoDone}
        </p>
      )}
      {active && (
        <p className="flex gap-2 text-xs text-muted-foreground">
          <Lock />
          {text.secret}
        </p>
      )}
      {build && <TeamGrows build={build} />}
      <Signed team={bids.team} />
      <Group id="my-bids" title={text.myBids} empty={text.noBids} lines={bids.bids} />
      {lastRound && lastRound.cards.length > 0 && <ClosedRound reveal={lastRound} />}
      {active &&
        bids.round &&
        (bids.round.done ? (
          <p
            role="status"
            className="rounded-xl bg-success/15 p-3 text-sm font-semibold text-success-text"
          >
            {text.roundDone(status?.waiting ?? [])}
          </p>
        ) : (
          <FinishRoundForm leagueId={leagueId} />
        ))}
      {bids.mercatoOpen && bids.round && status && (
        <RoundStatusList round={bids.round.round} players={status.players} />
      )}
      {active && <CloseMineForm leagueId={leagueId} blocked={blocked} />}
    </section>
  );
}
