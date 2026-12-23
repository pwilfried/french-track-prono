import Link from "next/link";
import { notFound } from "next/navigation";

import {
  listAdminClubs,
  listClubMerges,
  type AdminClub,
  type ClubMerge,
} from "@/application/club-admin";
import { getClubMinPlayers } from "@/application/club-ranking-settings";
import { UseCaseError } from "@/application/errors";
import { getClubStandings } from "@/application/ranking-page";
import { ErrorNotice } from "@/components/error-notice";
import { likelyDuplicate } from "@/domain/club";
import { isClubMinPlayers } from "@/domain/club-ranking";
import {
  createSupabaseClubAdminRepository,
  createSupabaseClubRankingSettingsRepository,
  createSupabaseRankingPageRepository,
} from "@/infra";

import { competitionsOfSeason, loadCompetitions, rankingSeason } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { ClubFileActions } from "./club-file-actions";
import { ClubFileTools } from "./club-file-tools";
import { MinPlayersCard } from "./min-players-card";

const text = messages.adminClubFile;

const dayMonth = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Paris",
});
const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** The file of a club (#1321): its place in the ranking, a club that looks like it, the minimum. */
export default async function AdminClubPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { client } = await adminOnly();

  let clubs: AdminClub[];
  let minPlayers: number;
  let merges: ClubMerge[];
  let everyClub: Awaited<ReturnType<ReturnType<typeof getClubStandings>["execute"]>>;
  try {
    clubs = await listAdminClubs({ clubs: createSupabaseClubAdminRepository(client) }).execute({
      query: "",
      pendingOnly: false,
      all: true,
    });
    merges = await listClubMerges({ clubs: createSupabaseClubAdminRepository(client) }).execute({
      clubId: id,
    });
    minPlayers = await getClubMinPlayers({
      clubSettings: createSupabaseClubRankingSettingsRepository(client),
    }).execute();
    const { coming, past } = await loadCompetitions();
    const all = [...coming, ...past];
    const ofSeason = await competitionsOfSeason(all, await rankingSeason(all));
    // Every club with a player with points: the effect of a minimum is counted from them.
    everyClub = await getClubStandings({
      pages: createSupabaseRankingPageRepository(client),
    }).execute({ competitionSlugs: ofSeason.map((c) => c.slug), minPlayers: 1 });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return (
      <AdminShell title={text.title} back={{ href: "/admin/clubs", label: text.back }}>
        <ErrorNotice retryHref={`/admin/clubs/${id}`} message={messages.errors.CLUBS_UNAVAILABLE} />
      </AdminShell>
    );
  }

  const club = clubs.find((c) => c.id === id);
  if (!club) notFound();

  const ranked = everyClub.filter((c) => c.players >= minPlayers);
  const mine = ranked.find((c) => c.clubId === id);
  const withPoints = everyClub.find((c) => c.clubId === id);
  const playersPerClub = new Map(everyClub.map((c) => [c.clubId, c.players]));
  // A club to validate that looks like this one (or the other way round): one tap to settle.
  const lookalike = clubs.find(
    (other) =>
      other.id !== id &&
      !other.validated &&
      club.validated &&
      likelyDuplicate(other, [club])?.id === id,
  );
  const twinOfThis = club.validated ? null : likelyDuplicate(club, clubs);

  return (
    <AdminShell title={club.name} section="clubs" back={{ href: "/admin/clubs", label: text.back }}>
      <div className="flex flex-wrap gap-1.5 text-sm font-bold">
        <span
          className={
            club.validated
              ? "rounded-full bg-success/15 px-2.5 py-1 text-success-text"
              : "rounded-full bg-gold-soft px-2.5 py-1 text-gold-ink"
          }
        >
          {club.validated ? messages.adminClubs.validated : messages.adminClubs.pending}
        </span>
        <span className="rounded-full border border-border px-2.5 py-1">
          {messages.adminClubs.originShort[club.source]}
        </span>
        {club.department && (
          <span className="rounded-full border border-border px-2.5 py-1">{club.department}</span>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-muted px-3 py-2.5">
          <dd className="font-game text-2xl font-bold tabular-nums">
            {mine ? text.rank(mine.rank) : text.noRank}
          </dd>
          <dt className="text-sm text-muted-foreground">{text.rankLabel}</dt>
        </div>
        <div className="rounded-xl bg-muted px-3 py-2.5">
          <dd className="font-game text-2xl font-bold tabular-nums text-gold-ink">
            {decimal.format(withPoints?.average ?? 0)}
          </dd>
          <dt className="text-sm text-muted-foreground">{text.averageLabel}</dt>
        </div>
        <div className="rounded-xl bg-muted px-3 py-2.5">
          <dd className="font-game text-2xl font-bold tabular-nums">{withPoints?.players ?? 0}</dd>
          <dt className="text-sm text-muted-foreground">{text.activeOf(club.playerCount)}</dt>
        </div>
      </dl>

      <ClubFileActions
        lookalike={
          lookalike
            ? {
                intro: text.lookalike(lookalike.name, lookalike.playerCount),
                clubId: lookalike.id,
                intoId: club.id,
              }
            : null
        }
      />
      {twinOfThis && (
        <p className="rounded-card bg-gold-soft p-3.5 text-sm font-semibold text-gold-ink">
          {text.looksLike(twinOfThis.name)}{" "}
          <Link
            href={`/admin/clubs/${twinOfThis.id}`}
            className="inline-flex min-h-11 items-center underline"
          >
            {text.openIt}
          </Link>
        </p>
      )}

      <section aria-labelledby="club-merges" className="flex flex-col gap-2">
        <h2 id="club-merges" className="text-lg font-bold">
          {text.mergesTitle}
        </h2>
        {merges.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.noMerges}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-card border border-border px-3.5">
            {merges.map((merge) => (
              <li key={merge.id} className="py-2.5 text-sm">
                {text.mergeLine(merge.name, dayMonth.format(new Date(merge.at)), merge.players)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ClubFileTools
        club={club}
        others={clubs
          .filter((c) => c.id !== id)
          .map(({ id: otherId, name, city, department, playerCount }) => ({
            id: otherId,
            name,
            city,
            department,
            playerCount,
          }))}
      />

      {isClubMinPlayers(minPlayers) && (
        <MinPlayersCard
          saved={minPlayers}
          clubId={id}
          clubName={club.name}
          playersPerClub={[...playersPerClub]}
        />
      )}
    </AdminShell>
  );
}
