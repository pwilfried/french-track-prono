import { messages } from "@/app/messages.fr";
import type { DisciplineFamily } from "@/domain/discipline";
import { managerFamilyOf, type ManagerSex } from "@/domain/manager-rules";
import { Singlet } from "@/components/game/singlet";
import { cn } from "@/lib/utils";

const text = messages.team;

export type AthleteCardState = "normal" | "absent";

/**
 * An athlete of a Manager team (#426, #1440), game direction: a night-blue card with their singlet
 * in the colours of their country, the price paid in a gold pastille, the country code and the
 * full name in condensed capitals (it wraps, never cut), then the event. Three fit on a line at
 * 320 px. On the lineup's bench (#427), one not entered in the competition is greyed
 * « Absent·e ». On the stadium, an athlete is a spot (`PlacedSpot`, #775).
 */
export function AthleteCard({
  athlete,
  paid = 0,
  state = "normal",
}: {
  athlete: {
    name: string;
    discipline: string;
    family: DisciplineFamily;
    sex: ManagerSex;
    countryCode?: string | null;
  };
  paid?: number;
  state?: AthleteCardState;
}) {
  const { name, discipline, family, sex, countryCode } = athlete;
  return (
    <article aria-label={text.cardLabel(name, discipline, paid)} className="relative rounded-card">
      {/* Only the card fades when absent: its tag stays readable. */}
      <div
        className={cn(
          "flex min-h-28 flex-col items-center gap-1 rounded-card bg-game-night p-2 text-center text-white shadow-sm ring-1 ring-white/15",
          state === "absent" && "opacity-50 grayscale",
        )}
      >
        <span className="flex w-full items-start justify-between gap-1">
          <span className="sr-only">{text.codes[managerFamilyOf(family) ?? "sprint"]}</span>
          <Singlet country={countryCode ?? null} size={34} />
          <span className="rounded-full bg-game-gold px-1.5 font-game text-xs font-black leading-5 tabular-nums text-game-night">
            {messages.catalogue.price(paid)}
          </span>
        </span>
        <p className="w-full break-words font-game text-sm font-black uppercase leading-tight">
          {countryCode && (
            <span aria-hidden className="mr-1 text-white/70">
              {countryCode}
            </span>
          )}
          {name}
        </p>
        <p className="w-full break-words text-[11px] leading-tight text-white/80">
          {discipline} {messages.catalogue.sexShort[sex]}
        </p>
      </div>
      {state === "absent" && (
        <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-nuit px-2 py-0.5 text-[11px] font-bold text-white ring-1 ring-white/40">
          {text.absent}
        </span>
      )}
    </article>
  );
}
