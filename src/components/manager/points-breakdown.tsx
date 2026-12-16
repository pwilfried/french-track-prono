import { messages } from "@/app/messages.fr";
import type { MyManagerScore } from "@/application/manager-scores";
import { Singlet } from "@/components/game/singlet";
import { Swap } from "@/components/game/icons";
import { cn } from "@/lib/utils";

const text = messages.managerPoints;

const BONUS_TONE: Record<string, string> = {
  first: "bg-game-medal-gold",
  second: "bg-game-medal-silver",
  third: "bg-game-medal-bronze",
};

const TITLE = "font-game text-2xl leading-none font-black uppercase";

/** The country code, quiet, before the name of an athlete (the singlet is decorative). */
function Who({ code, name, className }: { code: string | null; name: string; className?: string }) {
  return (
    <span className={cn("break-words", className)}>
      {code && <span className="font-bold text-game-ink-soft">{code} </span>}
      {name}
    </span>
  );
}

/**
 * « Mes points » of a scored competition (#431, #1036, #1626), in the Jeu direction: the three
 * figures (total in gold, « Tables ÷ 10 », « Bonus »), how the tables are used, then every athlete
 * who counted with their singlet, mark, calculation and place bonus (a substitute says whom they
 * replaced), then « Sur le banc »: the starters replaced and why, the substitutes who did not come in.
 */
export function PointsBreakdown({
  mine,
}: {
  mine: Pick<MyManagerScore, "divisor" | "carriedFrom" | "bench"> & {
    score: NonNullable<MyManagerScore["score"]>;
  };
}) {
  const { score, divisor, bench } = mine;
  return (
    <div className="flex flex-col gap-[18px]">
      <section aria-label={text.summary} className="flex flex-col gap-3">
        <dl className="grid grid-cols-3 gap-2">
          {(
            [
              [text.total, score.total, true],
              [text.hungarian(divisor), score.hungarian, false],
              [text.bonus, score.bonus, false],
            ] as const
          ).map(([label, value, total]) => (
            <div
              key={label}
              className={cn(
                "flex flex-col-reverse justify-end rounded-[14px] p-2.5",
                total ? "bg-game-gold text-game-night" : "bg-game-card ring-1 ring-game-line",
              )}
            >
              <dt className={cn("text-xs", total ? "font-bold" : "text-game-ink-soft")}>{label}</dt>
              <dd className="font-game text-[30px] leading-none font-black tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-[13px] leading-snug text-game-ink-soft">{text.explain(divisor)}</p>
        {score.jokers ? (
          <p className="text-[13px] font-semibold">
            {messages.managerJokers.inTotal(score.jokers)}
          </p>
        ) : null}
      </section>

      {!score.linedUp ? (
        <p role="status" className="rounded-[14px] bg-game-inset p-3.5 text-sm font-semibold">
          {text.noLineup}
        </p>
      ) : (
        <>
          {mine.carriedFrom !== null && (
            <p role="status" className="rounded-[14px] bg-game-inset p-3.5 text-sm font-semibold">
              {text.carriedFrom(mine.carriedFrom)}
            </p>
          )}
          <section aria-labelledby="starters" className="flex flex-col gap-2">
            <h2 id="starters" className={TITLE}>
              {text.starters}
            </h2>
            <ul aria-labelledby="starters" className="flex flex-col gap-2">
              {score.athletes.map((a) => {
                const out = a.status !== null && a.status !== "ok";
                return (
                  <li
                    key={a.athleteId}
                    aria-label={a.name}
                    className="flex items-center gap-2.5 rounded-2xl bg-game-card p-3 ring-1 ring-game-line"
                  >
                    <Singlet country={a.countryCode} size={36} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <Who code={a.countryCode} name={a.name} className="text-[15px] font-bold" />
                      <span className="text-xs text-game-ink-soft">
                        {a.status === "ok" ? (
                          <>
                            {a.discipline},{" "}
                            <b className="font-game text-sm text-game-ink">{a.mark}</b>
                          </>
                        ) : (
                          text.performance(a)
                        )}
                      </span>
                      {a.tablePoints !== undefined && (
                        <span className="flex flex-wrap items-center gap-1 text-xs text-game-ink-soft">
                          {text.calculation(a.tablePoints, divisor, a.points)}
                          {a.bonuses.map((b) => (
                            <span
                              key={b.bonus}
                              className={cn(
                                "rounded-full px-1.5 font-extrabold text-game-night",
                                BONUS_TONE[b.bonus] ?? "bg-game-gold",
                              )}
                            >
                              {text.bonusTag(b.bonus, b.points)}
                            </span>
                          ))}
                        </span>
                      )}
                      {a.tablePoints === undefined &&
                        a.bonuses.length > 0 &&
                        a.bonuses.map((b) => (
                          <span
                            key={b.bonus}
                            className={cn(
                              "self-start rounded-full px-1.5 text-xs font-extrabold text-game-night",
                              BONUS_TONE[b.bonus] ?? "bg-game-gold",
                            )}
                          >
                            {text.bonusTag(b.bonus, b.points)}
                          </span>
                        ))}
                      {a.substitution && (
                        <span className="flex items-center gap-1 text-xs font-bold text-game-gold-text">
                          <Swap className="size-3 shrink-0" />
                          {text.cameIn(a.starterName ?? "?", a.substitution.reason)}
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-lg bg-game-gold px-[7px] font-game text-xl leading-[1.3] font-black text-game-night tabular-nums",
                        (out || a.total === 0) && "bg-game-alert",
                      )}
                    >
                      {text.athletePoints(a.total)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
          <section aria-labelledby="bench" className="flex flex-col gap-2">
            <h2 id="bench" className={cn(TITLE, "text-[22px] text-game-section-title")}>
              {text.bench}
            </h2>
            {bench.replaced.length + bench.unused.length === 0 ? (
              <p className="text-sm text-game-ink-soft">{text.benchEmpty}</p>
            ) : (
              <ul
                aria-labelledby="bench"
                className="flex flex-col overflow-hidden rounded-2xl bg-game-nav"
              >
                {[
                  ...bench.replaced.map((r) => ({
                    id: r.athleteId,
                    name: r.name,
                    code: r.countryCode,
                    line: text.replaced(r.reason, r.status, r.mark, r.substituteName),
                  })),
                  ...bench.unused.map((u) => ({
                    id: u.athleteId,
                    name: u.name,
                    code: u.countryCode,
                    line: text.unused,
                  })),
                ].map((b) => (
                  <li
                    key={b.id}
                    aria-label={b.name}
                    className="flex items-center gap-2.5 border-b border-game-line px-3 py-2.5 last:border-b-0"
                  >
                    <Singlet country={b.code} size={30} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <Who code={b.code} name={b.name} className="text-sm font-bold" />
                      <span className="text-xs text-game-ink-soft">{b.line}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
