import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { Announcement, MyNationalTeam } from "@/application/national-team";
import { Animal } from "@/components/band/animal";
import { ShareLink } from "@/components/championship/share-link";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { animalOrHare } from "@/domain/band";
import { announcementResult } from "@/domain/national-selection";

import { TeamTrack } from "./team-track";

const text = messages.nationalTeam.announcement;

/** « lundi 2 août », from a day (YYYY-MM-DD). */
export const announcementDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/** « Le grand absent »: one name, never a « worst pick » (#2098). */
export function GreatAbsent({
  athlete,
  mine,
}: {
  athlete: NonNullable<Announcement["greatAbsent"]>;
  /** The player picked them too. */
  mine: boolean;
}) {
  const [event] = athlete.disciplines;
  return (
    <section
      aria-labelledby="great-absent"
      className="flex items-center gap-3.5 rounded-2xl bg-game-card p-4 ring-1 ring-game-edge"
    >
      <Animal kind={animalOrHare(event?.family)} size="medium" />
      <div className="min-w-0">
        <h2 id="great-absent" className="text-sm font-semibold text-game-ink-soft">
          {text.greatAbsent}
        </h2>
        <p className="font-game text-[30px] leading-none font-black [overflow-wrap:anywhere] uppercase">
          {athlete.name}
        </p>
        {event && <p className="mt-0.5 text-sm text-game-ink-soft">{event.name}</p>}
        <p className="mt-1.5 text-sm">{text.wanted(athlete.percent, athlete.gender, mine)}</p>
      </div>
    </section>
  );
}

/**
 * The player's team once the real selection is known (#2343, boards/2098 overview 5): how many go,
 * the points, each athlete selected or not, then « le grand absent ».
 */
export function NationalTeamAnnounced({
  team,
  announcement,
  path,
  competition,
}: {
  /** At least one pick. */
  team: MyNationalTeam;
  announcement: Announcement;
  /** This page: to share, and above the ranking. */
  path: string;
  competition: string;
}) {
  const { picks } = team;
  const { selected, greatAbsent, nextOn } = announcement;
  const { going, points, rare } = announcementResult(picks, selected);
  const others = picks.length - going;
  return (
    <>
      <TeamTrack
        picks={picks}
        size={picks.length}
        fateOf={({ athleteId }) => {
          const found = selected.find((s) => s.athleteId === athleteId);
          return found ? (found.rare ? "rare" : "selected") : "notSelected";
        }}
      >
        <div className="px-1 pt-4 pb-3">
          <h2 className="font-game text-[44px] leading-none font-black uppercase">
            {text.title(going, picks.length)}
          </h2>
          <p className="mt-1 font-semibold">
            {text.points(points, going, rare, rare * team.rareBonus)}
          </p>
        </div>
      </TeamTrack>
      {nextOn && others > 0 && (
        <p className="text-sm">{text.next(others, announcementDay(nextOn))}</p>
      )}
      {greatAbsent && (
        <GreatAbsent
          athlete={greatAbsent}
          mine={picks.some((p) => p.athleteId === greatAbsent.athleteId)}
        />
      )}
      <ShareLink
        path={path}
        title={messages.nationalTeam.title}
        line={text.shareText(competition, going, picks.length)}
        label={messages.nationalTeam.share}
        primary
      />
      <Link href={`${path}/classement`} className={GAME_OUTLINE_BUTTON}>
        {messages.championship.seeRanking}
      </Link>
    </>
  );
}
