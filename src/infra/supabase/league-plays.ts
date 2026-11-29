import { isPredictionJoker, type LeaguePlay } from "@/domain/league-jokers";

/**
 * A joker played in a league as the database gives it: `league_joker_plays_of`, and the jokers of
 * `admin_moment_leagues` and `admin_trophy_facts` (#1271). Older rows may lack the last fields.
 */
export type LeaguePlayRow = {
  user_id: string;
  event_id: string;
  kind: string;
  /** A sabotage: the member aimed at. */
  target_id?: string | null;
  /** A chrono: the winner's mark put down (numeric, may come as text). */
  mark?: number | string | null;
  /** When it was put down: the first sabotage on a member counts (#1247). */
  played_at?: string | null;
  /** Back in the hand: a sabotage that missed, a chrono without the winner's mark (#1248). */
  missed?: boolean | null;
};

/** The league jokers of the rows, with their target, mark and fate; other kinds left out. */
export function leaguePlaysOf(rows: readonly LeaguePlayRow[] | null | undefined): LeaguePlay[] {
  return (rows ?? []).flatMap((row): LeaguePlay[] =>
    isPredictionJoker(row.kind)
      ? [
          {
            userId: row.user_id,
            eventId: row.event_id,
            joker: row.kind,
            ...(row.played_at ? { playedAt: new Date(row.played_at).toISOString() } : {}),
            ...(row.target_id ? { target: row.target_id } : {}),
            ...(row.mark != null ? { mark: Number(row.mark) } : {}),
            ...(row.missed ? { failed: true } : {}),
          },
        ]
      : [],
  );
}
