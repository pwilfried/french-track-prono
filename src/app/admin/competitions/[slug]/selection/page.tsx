import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getCompetitionFile } from "@/application/list-competitions";
import { getNationalSelection } from "@/application/national-selection";
import { getNationalTeamForAdmin } from "@/application/national-team-admin";
import { ErrorNotice } from "@/components/error-notice";
import { RealSelectionForm } from "@/components/national-team/real-selection-form";
import { parisToUtc, TIME_ZONE } from "@/domain/competition";
import type { NationalTeamRules } from "@/domain/national-team";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabaseNationalSelectionRepository,
  createSupabaseNationalTeamAdminRepository,
} from "@/infra";

import { messages } from "../../../../messages.fr";
import { adminOnly } from "../../../guard";
import { AdminShell } from "../../admin-shell";
import { createSelectedAthletesAction, publishNationalSelectionAction } from "./actions";
import { NationalTeamForm } from "./national-team-form";

const text = messages.adminNationalTeam;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: TIME_ZONE });
const instant = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: TIME_ZONE,
  });
const midnight = (isoDay: string) => parisToUtc(`${isoDay}T00:00`);

/** The published rules, to read only. */
function PublishedRules({ rules }: { rules: NationalTeamRules }) {
  const number = (n: number) => n.toLocaleString("fr-FR");
  const sections: [string, [string, string][]][] = [
    [
      text.datesTitle,
      [
        [text.opensOn, day(midnight(rules.opensOn))],
        [text.lockAt, instant(rules.lockAt)],
      ],
    ],
    [
      text.teamTitle,
      [
        [text.teamSize, number(rules.teamSize)],
        [text.minPerGender, number(rules.minPerGender)],
      ],
    ],
    [
      text.announcementTitle,
      [
        [text.selectionPoints, number(rules.selectionPoints)],
        [text.rareBonus, number(rules.rareBonus)],
        [text.rareBelowPercent, number(rules.rareBelowPercent)],
        [text.rareMinPlayers, number(rules.rareMinPlayers)],
      ],
    ],
    [text.finalsTitle, rules.finalPoints.map((p, i) => [text.place(i + 1), number(p)])],
  ];
  return sections.map(([title, rows]) => (
    <section key={title} className="rounded-card border border-border bg-card p-3.5">
      <h2 className="font-display text-xl font-bold uppercase">{title}</h2>
      <dl>
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-border py-2 last:border-b-0"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {title === text.finalsTitle && <p className="text-sm text-muted-foreground">{text.relays}</p>}
    </section>
  ));
}

/**
 * « Ma sélection » of a competition: its rules, frozen once published (#2342, boards/2098), then,
 * once the game is locked, the real selection (#2343).
 */
export default async function AdminNationalTeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ publie?: string }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const { publie } = await searchParams;
  let loaded;
  try {
    const file = await getCompetitionFile({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ slug });
    const settings = await getNationalTeamForAdmin({
      nationalTeams: createSupabaseNationalTeamAdminRepository(client),
    }).execute({ competitionSlug: slug, startsOn: file.startsOn });
    const selection =
      settings.state === "published"
        ? await getNationalSelection({
            selections: createSupabaseNationalSelectionRepository(client),
          }).execute({ competitionSlug: slug, now: new Date() })
        : null;
    loaded = { file, ...settings, selection };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "COMPETITION_NOT_FOUND") notFound();
    return (
      <AdminShell
        title={text.title}
        back={{ href: `/admin/competitions/${slug}`, label: messages.adminCompetitions.title }}
      >
        <ErrorNotice
          retryHref={`/admin/competitions/${slug}/selection`}
          message={messages.errors.NATIONAL_TEAM_UNAVAILABLE}
        />
      </AdminShell>
    );
  }
  const { file, state, game, french, selection } = loaded;
  const back = { href: `/admin/competitions/${slug}`, label: file.name };
  if (selection?.locked) {
    const real = messages.adminNationalSelection;
    return (
      <AdminShell title={real.title} back={back}>
        <p className="text-muted-foreground">
          {real.intro(file.name, selection.players)}
          {selection.published && ` ${real.publishedOn(instant(selection.published.publishedAt))}`}
        </p>
        <RealSelectionForm
          french={selection.french}
          published={selection.published}
          dates={selection.dates}
          publish={publishNationalSelectionAction.bind(null, slug)}
          create={createSelectedAthletesAction.bind(null, slug)}
        />
        <details>
          <summary className="min-h-12 cursor-pointer py-3 font-bold">{text.rules}</summary>
          <div className="flex flex-col gap-4">
            <PublishedRules rules={game} />
          </div>
        </details>
      </AdminShell>
    );
  }
  return (
    <AdminShell title={text.title} back={back}>
      <p className="text-muted-foreground">
        {text.dates(file.name, day(midnight(file.startsOn)), day(midnight(file.endsOn)))}
      </p>
      {state === "published" ? (
        <>
          {publie !== undefined && (
            <p
              role="status"
              className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
            >
              {text.published}
            </p>
          )}
          <p>{text.introPublished(instant(game.publishedAt ?? ""))}</p>
          <p>{text.selectionLater(instant(game.lockAt))}</p>
          <PublishedRules rules={game} />
        </>
      ) : (
        <NationalTeamForm slug={slug} initial={game} french={french} />
      )}
    </AdminShell>
  );
}
