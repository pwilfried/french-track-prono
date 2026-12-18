import { getAthleteRaces } from "@/application/race-history";
import { getSeasonCutover } from "@/application/season";
import { SubmitButton } from "@/components/account/submit-button";
import type { AthleteFile } from "@/application/edit-athlete";
import { COUNTED_LEVELS, MAX_RACES } from "@/domain/race-history";
import { seasonName, seasonOf } from "@/domain/season";
import { createSupabaseRaceHistoryRepository, createSupabaseSeasonRepository } from "@/infra";

import { currentDay } from "../../../competition";
import { messages } from "../../../messages.fr";
import { recordProposalAction, setRaceCountAction } from "../../meetings/actions";

const text = messages.adminRaces;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";

/**
 * The races of an athlete by season and level (#1264), the correction by hand (kept apart), and
 * the PB and SB read in a timing PDF, written only if the admin takes them.
 */
export async function AthleteRaces({
  client,
  file,
  slug,
}: {
  client: Parameters<typeof createSupabaseRaceHistoryRepository>[0];
  file: AthleteFile;
  slug: string;
}) {
  const races = createSupabaseRaceHistoryRepository(client);
  const [loaded, cutover] = await Promise.all([
    getAthleteRaces({ races })
      .execute({ athleteId: file.athleteId })
      .catch(() => null),
    getSeasonCutover({ seasons: createSupabaseSeasonRepository(client) }).execute(),
  ]);
  const current = seasonOf(currentDay(), cutover);
  const seasons = [
    ...new Set([
      current,
      current - 1,
      current - 2,
      ...(loaded?.seasons.map((s) => s.season) ?? []),
    ]),
  ].sort((a, b) => b - a);

  return (
    <section
      id="courses"
      aria-labelledby="races-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="races-title" className="font-bold">
        {text.races}
      </h2>
      <p className="text-sm text-muted-foreground">{text.racesHint}</p>
      {!loaded ? (
        <p className="text-sm text-accent-text">{messages.errors.RACE_HISTORY_UNAVAILABLE}</p>
      ) : loaded.seasons.length === 0 ? (
        <p className="rounded-xl bg-muted p-3 text-sm">{text.noRaces}</p>
      ) : (
        <ul aria-label={text.races} className="flex flex-col gap-2">
          {loaded.seasons.map((season) => (
            <li key={season.season} className="flex flex-col gap-1 rounded-xl bg-muted p-3">
              <span className="font-semibold">
                {text.season(seasonName(season.season))} · {text.raceCount(season.total)}
              </span>
              {COUNTED_LEVELS.filter(
                (level) =>
                  season.byLevel[level].counted > 0 || season.byLevel[level].adjustment !== 0,
              ).map((level) => (
                <span key={level} className="text-sm">
                  {text.levels[level]} : {text.raceCount(season.byLevel[level].total)}
                  {season.byLevel[level].adjustment !== 0 &&
                    ` (${text.adjusted(season.byLevel[level].adjustment)})`}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}

      <form action={setRaceCountAction} className="flex flex-col gap-2">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="athleteId" value={file.athleteId} />
        <h3 className="text-sm font-bold">{text.correctTitle}</h3>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-xs font-semibold">
            {text.correctSeason}
            <select name="season" defaultValue={current} className={field}>
              {seasons.map((s) => (
                <option key={s} value={s}>
                  {seasonName(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-1 flex-col gap-1 text-xs font-semibold">
            {text.levelLabel}
            <select name="level" className={field}>
              {COUNTED_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {text.levels[level]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {text.correctCount}
          <input
            name="count"
            type="number"
            min={0}
            max={MAX_RACES}
            required
            inputMode="numeric"
            className={`${field} font-mono`}
          />
        </label>
        <SubmitButton variant="outline" pendingLabel={text.correcting}>
          {text.correct}
        </SubmitButton>
      </form>

      {loaded && loaded.proposals.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">{text.proposals}</h3>
          <p className="text-sm text-muted-foreground">{text.proposalsHint}</p>
          {loaded.proposals.map((p) => {
            const now = file.records.find(
              (r) => r.discipline === p.discipline && r.kind === p.kind,
            );
            return (
              <form
                key={`${p.discipline}-${p.kind}`}
                action={recordProposalAction}
                className="flex flex-col gap-2 rounded-xl bg-muted p-3"
              >
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="athleteId" value={file.athleteId} />
                <input type="hidden" name="discipline" value={p.discipline} />
                <input type="hidden" name="kind" value={p.kind} />
                <span className="font-semibold">
                  {text.proposal(messages.athlete[p.kind], p.discipline, p.mark)}
                </span>
                <span className="text-sm text-muted-foreground">
                  {text.proposalFrom(p.meetingName, now?.mark ?? null)}
                </span>
                <div className="flex gap-2">
                  <button
                    name="take"
                    value="1"
                    className="min-h-11 flex-1 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground"
                  >
                    {text.take}
                  </button>
                  <button
                    name="take"
                    value="0"
                    className="min-h-11 flex-1 rounded-full border border-border px-4 text-sm font-bold"
                  >
                    {text.refuse}
                  </button>
                </div>
              </form>
            );
          })}
        </div>
      )}
    </section>
  );
}
