import { messages } from "@/app/messages.fr";
import { type StatuetteShape } from "@/components/band/statuette";
import { Cup, Laurel, Medal, Stopwatch, Bars, Baton, Flag } from "@/components/game/icons";
import { seasonName } from "@/domain/season";
import {
  trophyKey,
  type Metal,
  type Trophy,
  type TrophyKind,
  type TrophyShelf,
} from "@/domain/trophies";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/components/game/section-title";

const text = messages.trophies;

/** The kinds that wear an animal. */
const STATUETTES = ["league", "manager", "pentathlon", "national_team"] as const;
type StatuetteKind = (typeof STATUETTES)[number];
const isStatuette = (kind: TrophyKind): kind is StatuetteKind =>
  (STATUETTES as readonly TrophyKind[]).includes(kind);

/** The form of each kind without an animal: the drawing of the feat (#856). */
const FORM: Record<Exclude<TrophyKind, StatuetteKind>, StatuetteShape> = {
  general: "laurel",
  chrono: "chrono",
  record: "record",
  witness: "witness",
};

/** The forms the latest shelf keeps a slot for, won or still to win (#856). */
const FEATS = Object.keys(FORM) as (keyof typeof FORM)[];

/** The statuette's name (« Guépard d'or », « Chrono figé ») and what it was won in. */
function trophyLabel(trophy: Trophy): { name: string; detail: string } {
  const kind = text.kinds[trophy.kind];
  const base =
    trophy.kind === "league" && trophy.animal ? messages.band.animals[trophy.animal] : kind.name;
  return {
    name: trophy.metal ? `${base} ${messages.band.metals[trophy.metal]}` : kind.name,
    detail: !trophy.leagueName
      ? kind.detail
      : trophy.kind === "manager"
        ? text.managerDetail(trophy.leagueName)
        : trophy.leagueName,
  };
}

/** What the statuette of a trophy shows; shared by the showcase and the celebration (#1135). */
export function statuetteOf(trophy: Trophy) {
  const label = trophyLabel(trophy);
  // A feat has no metal of its own: it is cast in gold.
  const metal = trophy.metal ?? "gold";
  const shape = isStatuette(trophy.kind) ? (trophy.animal ?? "lievre") : FORM[trophy.kind];
  return {
    shape,
    metal,
    title: label.name,
    plaque: [label.detail, text.season(seasonName(trophy.season))],
    center: trophy.kind === "general" ? text.laurelPlace[metal] : undefined,
  };
}

/**
 * The line drawing of each kind of trophy (#1489): a cup for a league, the drawing of the feat
 * else. Also the catalogue of the back-office (#1315).
 */
export const TROPHY_ART = {
  general: Laurel,
  league: Cup,
  manager: Cup,
  pentathlon: Medal,
  national_team: Flag,
  chrono: Stopwatch,
  record: Bars,
  witness: Baton,
} as const;

const METAL_TEXT: Record<Metal, string> = {
  gold: "text-game-medal-gold-ink",
  silver: "text-game-medal-silver-ink",
  bronze: "text-game-medal-bronze-ink",
};

/** One object on the shelf: drawn in the colour of its medal, named, with what it was won in. */
function TrophyObject({
  kind,
  metal,
  title,
  lines,
  fresh = false,
}: {
  kind: TrophyKind;
  /** Null for a slot still to win: muted. */
  metal: Metal | null;
  title: string;
  lines: string[];
  fresh?: boolean;
}) {
  const Art = TROPHY_ART[kind];
  return (
    <li
      data-kind={kind}
      data-metal={metal ?? "empty"}
      data-fresh={fresh ? "true" : undefined}
      className={cn(
        "relative flex min-w-0 flex-col items-center gap-1 border-b-[6px] border-game-tartan px-1 pt-3 pb-2 text-center",
        fresh && "motion-safe:animate-trophy-glow",
        !metal && "opacity-60",
      )}
    >
      {fresh && (
        <span className="absolute top-0 left-1/2 z-10 -translate-x-1/2 rounded-full bg-game-action px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white">
          {text.celebration.fresh}
        </span>
      )}
      <Art
        className={cn("mt-2 size-14", metal ? METAL_TEXT[metal] : "text-game-ink-muted")}
        strokeWidth={1.5}
      />
      <span className="max-w-full font-game text-base leading-tight font-black break-words">
        {title}
      </span>
      {lines.map((line) => (
        <span
          key={line}
          className="max-w-full text-[11px] leading-tight break-words text-game-ink-soft"
        >
          {line}
        </span>
      ))}
    </li>
  );
}

function TrophyStatuette({ trophy, fresh }: { trophy: Trophy; fresh: boolean }) {
  const label = trophyLabel(trophy);
  return (
    <TrophyObject
      kind={trophy.kind}
      metal={trophy.metal ?? "gold"}
      title={label.name}
      lines={[label.detail]}
      fresh={fresh}
    />
  );
}

function EmptySlot({ kind }: { kind: keyof typeof FORM }) {
  return (
    <TrophyObject
      kind={kind}
      metal={null}
      title={text.kinds[kind].name}
      lines={[text.toWin, text.conditions[kind]]}
    />
  );
}

/** « Vitrine » (#822): one shelf per season, the latest first; an empty one says how to start.
 * The new trophies glow with a « Nouveau » tag (#1135). */
export function TrophyShowcase({
  shelves,
  fresh = [],
}: {
  shelves: TrophyShelf[];
  /** The `trophyKey` of the trophies just celebrated: tagged « Nouveau » until the next visit. */
  fresh?: string[];
}) {
  return (
    <section aria-labelledby="trophies" className="flex flex-col gap-2">
      <h2 id="trophies" className={SECTION_TITLE}>
        {text.title}
      </h2>
      {shelves.length === 0 ? (
        <p className="rounded-card border border-dashed border-border bg-muted p-4 text-sm font-semibold text-muted-foreground">
          {text.empty}
        </p>
      ) : (
        shelves.map((shelf, i) => (
          <div
            key={shelf.season}
            role="group"
            aria-labelledby={`shelf-${shelf.season}`}
            className="flex flex-col gap-1 overflow-hidden rounded-card bg-game-card px-3 pt-3 ring-1 ring-game-line"
          >
            <p
              id={`shelf-${shelf.season}`}
              className="flex items-baseline justify-between gap-2 font-semibold"
            >
              <span>{text.season(seasonName(shelf.season))}</span>
              <span className="text-sm font-normal text-game-ink-soft">
                {text.count(shelf.trophies.length)}
              </span>
            </p>
            {/* The shelf itself: the statuettes stand on a thick board. On the latest one, each
                feat not won yet keeps its slot, dashed, with what it takes. */}
            <ul className="-mx-3 grid grid-cols-3 gap-x-px gap-y-0 px-3 pb-1">
              {shelf.trophies.map((t) => (
                <TrophyStatuette
                  key={`${t.kind}-${t.leagueId ?? ""}`}
                  trophy={t}
                  fresh={fresh.includes(trophyKey(t))}
                />
              ))}
              {i === 0 &&
                FEATS.filter((k) => !shelf.trophies.some((t) => t.kind === k)).map((k) => (
                  <EmptySlot key={k} kind={k} />
                ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
