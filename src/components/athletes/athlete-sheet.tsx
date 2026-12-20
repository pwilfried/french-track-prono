import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { AthleteSeasons } from "@/application/browse-athletes";
import { Animal } from "@/components/band/animal";
import { ChevronLeft } from "@/components/game/icons";
import { Singlet } from "@/components/game/singlet";
import { disciplineRecords, type AthleteSheet, type SheetRecord } from "@/domain/athlete";
import { isRegular, type AthleteLevel } from "@/domain/athlete-list";
import { animalOrHare } from "@/domain/band";
import type { DisciplineFamily } from "@/domain/discipline";
import { seasonName } from "@/domain/season";
import { cn } from "@/lib/utils";

import { athleteEvent } from "./athlete-row";
import { ParticipationTabs } from "./participation-block";

const text = messages.athlete;

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayOf = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));

/** Where the back link leads, and so what it says (#679, #699). */
export type SheetBack = { href: string; to: keyof typeof text.backTo };

const sectionTitle = "font-game text-2xl leading-none font-black uppercase";
const card = "rounded-2xl bg-game-card p-4 ring-1 ring-game-edge";

/** The tartan band with the back link and the singlet in the colours of the country. */
function Banner({ back, country }: { back: SheetBack; country: string | null }) {
  const to = text.backTo[back.to];
  return (
    <section
      aria-label={text.hero}
      className="relative flex h-40 items-start justify-between overflow-hidden px-2 pt-2"
      style={{
        background:
          "repeating-linear-gradient(180deg, var(--game-tartan) 0 38px, rgb(255 255 255 / 0.55) 38px 40px)",
      }}
    >
      <Link
        href={back.href}
        aria-label={to.aria}
        className="relative z-10 inline-flex min-h-11 items-center gap-1 rounded-full bg-game-night/70 pr-3.5 pl-2 text-sm font-bold text-white"
      >
        <ChevronLeft className="size-5" />
        <span>{to.label}</span>
      </Link>
      {country !== null && (
        <Singlet country={country} size={112} className="absolute right-6 bottom-[-12px]" />
      )}
    </section>
  );
}

/** A mark still to check, said in words; a tap tells why (no more red « ? »). */
function ToCheck() {
  return (
    <details className="group text-xs">
      <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 font-bold text-game-copper-text underline underline-offset-2">
        {text.toCheck}
      </summary>
      <span className="mt-1 block text-game-ink-soft">{text.toCheckHelp}</span>
    </details>
  );
}

/** One tile, Record or Saison: the mark, where and when on two lines, its source. */
function MarkTile({
  title,
  record,
  empty,
  label,
}: {
  title: string;
  record: SheetRecord | null;
  empty: string;
  /** The words in full for a screen reader. */
  label?: string;
}) {
  return (
    <div
      role={label ? "group" : undefined}
      aria-label={label}
      className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-game-tile p-3"
    >
      <span className="text-xs font-bold text-game-ink-soft">{title}</span>
      {record ? (
        <>
          <span className="font-game text-3xl leading-tight font-extrabold tabular-nums">
            {record.mark}
          </span>
          {!record.verified && <ToCheck />}
          {record.meeting && <span className="text-xs break-words">{record.meeting}</span>}
          {record.date && <span className="text-xs text-game-ink-soft">{dayOf(record.date)}</span>}
          {record.source && (
            <span className="text-[11px] text-game-ink-soft">{text.sources[record.source]}</span>
          )}
        </>
      ) : (
        <>
          <span className="font-game text-2xl leading-tight font-extrabold text-game-ink-soft">
            {text.notYet}
          </span>
          <span className="text-xs text-game-ink-soft">{empty}</span>
        </>
      )}
    </div>
  );
}

/** « Lyon, 2024 », or « à vérifier » for a mark not checked yet. */
function noteOf(record: SheetRecord): string {
  if (!record.verified) return text.toCheck;
  return [record.meeting, record.date?.slice(0, 4)].filter(Boolean).join(", ");
}

/**
 * The athlete page of the game direction (#1345, decision of 18 Dec. 2026, mockup `Fiche` of
 * 19 Dec.), whatever page it was opened from: tartan band and singlet (never a photo), name in
 * capitals, price in a gold pill; Record and Saison of the main discipline, the other disciplines
 * below; « Sa participation » by season and level; « Sa cote Manager »; the Wikipedia link. No age.
 */
export function AthleteSheetView({
  sheet,
  season,
  back,
  families = {},
  level = "unknown",
  participation = null,
  status = "ready",
  retryHref = "",
}: {
  sheet?: AthleteSheet;
  /** The calendar year of the season bests (a rule of athletics). */
  season: number;
  back: SheetBack;
  /** The family of each discipline the athlete has, for its animal. */
  families?: Record<string, DisciplineFamily>;
  level?: AthleteLevel;
  /** Null when it could not be read: the block says so. */
  participation?: AthleteSeasons | null;
  status?: "ready" | "loading" | "error";
  retryHref?: string;
}) {
  if (status === "loading" || (status === "ready" && !sheet)) {
    return (
      <div role="status" aria-label={text.loading} className="flex flex-col gap-4">
        <div className="h-40 animate-pulse bg-game-tile motion-reduce:animate-none" />
        <div className="mx-4 h-16 animate-pulse rounded-2xl bg-game-tile motion-reduce:animate-none" />
        <div className="mx-4 h-32 animate-pulse rounded-2xl bg-game-tile motion-reduce:animate-none" />
      </div>
    );
  }
  if (status === "error" || !sheet) {
    return (
      <div className="flex flex-col">
        <Banner back={back} country={null} />
        <section
          role="alert"
          className={cn(card, "mx-4 mt-4 flex flex-col items-center gap-2 text-center")}
        >
          <Animal kind="ours" className="size-[72px]" />
          <h1 className={sectionTitle}>{text.unavailableTitle}</h1>
          <p className="text-sm text-game-ink-soft">{text.unavailable}</p>
          <Link
            href={retryHref}
            className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl bg-game-action font-bold text-white shadow-[0_3px_0_var(--game-action-shadow)]"
          >
            {text.retry}
          </Link>
        </section>
      </div>
    );
  }

  const main = sheet.disciplines[0] ?? null;
  const blocks = disciplineRecords(sheet, season);
  const mainBlock = blocks.find((b) => b.discipline === main) ?? null;
  const others = blocks.filter((b) => b.discipline !== main);
  // A season best equal to the record is not repeated (#938): the record of this year is it.
  const seasonBestOf = (pb: SheetRecord | null, sb: SheetRecord | null) =>
    sb ?? (pb?.date?.startsWith(String(season)) ? pb : null);
  const surfaces = (
    [
      {
        key: "outdoor",
        pb: mainBlock?.pb ?? null,
        sb: seasonBestOf(mainBlock?.pb ?? null, mainBlock?.sb ?? null),
      },
      {
        key: "indoor",
        pb: mainBlock?.indoorPb ?? null,
        sb: seasonBestOf(mainBlock?.indoorPb ?? null, mainBlock?.indoorSb ?? null),
      },
    ] as const
  ).filter((surface) => surface.pb || surface.sb);
  const event = athleteEvent(main, sheet.gender);
  const reference = participation?.seasons.find((s) => s.season === participation.referenceSeason);
  const referenceRate = reference?.rate ?? null;
  const raced = participation?.seasons.some((s) => s.levels.length > 0) ?? false;
  const familyOf = (discipline: string | null) => (discipline ? families[discipline] : undefined);

  return (
    <div className="flex flex-col gap-5 pb-4">
      <Banner back={back} country={sheet.countryCode} />
      <header className="flex items-start gap-3 px-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-game text-4xl leading-[0.92] font-black break-words uppercase">
            {sheet.name}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-game-ink-soft">
            <span className="font-game text-base font-bold text-game-ink">{sheet.countryCode}</span>
            <span className="inline-flex items-center gap-1">
              <Animal kind={animalOrHare(familyOf(main))} className="size-[22px]" />
              {event}
            </span>
          </p>
        </div>
        {sheet.managerPrice !== null && (
          <div className="flex shrink-0 flex-col items-center gap-0.5">
            <span className="rounded-2xl bg-game-gold px-3 py-1 font-game text-3xl font-extrabold text-game-night tabular-nums">
              <span aria-hidden="true">
                {sheet.managerPrice}
                <span className="text-lg"> {text.priceUnit}</span>
              </span>
              <span className="sr-only">{text.priceLabel(sheet.managerPrice)}</span>
            </span>
            <span aria-hidden="true" className="text-[11px] font-semibold text-game-ink-soft">
              {text.priceCaption}
            </span>
          </div>
        )}
      </header>

      <section aria-label={text.record} className="flex flex-col gap-2 px-4">
        {surfaces.length === 0 ? (
          <div className="grid grid-cols-2 gap-2">
            <MarkTile title={text.record} record={null} empty={text.noRecord} />
            <MarkTile title={text.seasonTitle(season)} record={null} empty={text.noSeason} />
          </div>
        ) : (
          <>
            <div className={cn("grid gap-2", surfaces.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
              {surfaces.map((surface) => (
                <div key={surface.key} className="flex min-w-0 flex-col gap-2">
                  <h2 className="text-sm font-bold text-game-ink-soft">{text[surface.key]}</h2>
                  <div
                    className={cn(
                      "grid gap-2",
                      surfaces.length > 1 ? "grid-cols-1" : "grid-cols-2",
                    )}
                  >
                    <MarkTile
                      title={text.record}
                      record={surface.pb}
                      empty={text.noRecord}
                      label={surface.pb ? text.pbAria(surface.key, surface.pb.mark) : undefined}
                    />
                    <MarkTile
                      title={text.seasonTitle(season)}
                      record={surface.sb}
                      empty={text.noSeason}
                      label={
                        surface.sb ? text.sbAria(surface.key, season, surface.sb.mark) : undefined
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-game-ink-soft">{text.legend(season)}</p>
          </>
        )}
      </section>

      {others.length > 0 && (
        <section aria-labelledby="others-title" className="px-4">
          <h2 id="others-title" className="text-sm font-bold text-game-ink-soft">
            {text.others}
          </h2>
          <ul className="mt-1">
            {others.map((block) => (
              <li
                key={block.discipline}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-game-line py-2.5 text-sm"
              >
                <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
                  <Animal kind={animalOrHare(familyOf(block.discipline))} className="size-[22px]" />
                  {block.discipline}
                </span>
                {(
                  [
                    ["outdoor", block.pb, block.sb],
                    ["indoor", block.indoorPb, block.indoorSb],
                  ] as const
                )
                  .filter(([, pb, sb]) => pb || sb)
                  .map(([key, pb, sb], _, rows) => (
                    <span key={key} className="flex basis-full flex-col">
                      {rows.length > 1 && (
                        <span className="text-[11px] text-game-ink-soft">{text[key]}</span>
                      )}
                      <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        {(
                          [
                            [messages.athleteRow.pb, pb],
                            [text.seasonTitle(season), sb],
                          ] as const
                        ).map(([title, record]) => (
                          <span key={title} className="flex items-baseline gap-1">
                            <span className="text-xs text-game-ink-soft">{title}</span>
                            <span className="font-game text-base font-bold tabular-nums">
                              {record?.mark ?? text.notYet}
                            </span>
                            {record && (
                              <span className="text-xs text-game-ink-soft">{noteOf(record)}</span>
                            )}
                          </span>
                        ))}
                      </span>
                    </span>
                  ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="participation-title"
        className={cn(card, "mx-4 flex flex-col gap-3")}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="participation-title" className={sectionTitle}>
            {text.participation}
          </h2>
          {isRegular(referenceRate) && (
            <span className="inline-flex h-6 items-center rounded-full px-2.5 text-xs font-bold ring-1 ring-game-ink ring-inset">
              {messages.athleteRow.regular(sheet.gender)}
            </span>
          )}
        </div>
        {participation === null ? (
          <p className="text-sm text-game-ink-soft">{messages.errors.ATHLETES_UNAVAILABLE}</p>
        ) : raced ? (
          <ParticipationTabs participation={participation} event={event} />
        ) : (
          <p className="text-sm text-game-ink-soft">{text.noRaces}</p>
        )}
      </section>

      <section aria-labelledby="price-title" className={cn(card, "mx-4 flex flex-col gap-3")}>
        <h2 id="price-title" className={sectionTitle}>
          {text.price}
        </h2>
        <p className="text-sm text-game-ink-soft">{text.priceExplain}</p>
        <ul className="grid grid-cols-2 gap-2">
          {(
            [
              [text.factors.level, text.levelWord[level]],
              [
                text.factors.participation,
                referenceRate === null || !participation
                  ? text.noParticipation
                  : text.participationIn(referenceRate, seasonName(participation.referenceSeason)),
              ],
            ] as const
          ).map(([title, value]) => (
            <li key={title} className="flex flex-col gap-0.5 rounded-xl bg-game-tile p-3">
              <span className="text-xs font-bold text-game-ink-soft">{title}</span>
              <span className="font-semibold">{value}</span>
            </li>
          ))}
        </ul>
      </section>

      {sheet.wikipediaUrl && (
        <a
          href={sheet.wikipediaUrl}
          target="_blank"
          rel="noopener"
          aria-label={text.wikipediaLabel(sheet.name)}
          className="mx-4 inline-flex min-h-11 items-center gap-1.5 self-start font-semibold underline underline-offset-2"
        >
          {text.wikipedia}
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
        </a>
      )}
    </div>
  );
}
