import Link from "next/link";
import type { ReactNode } from "react";

import type { PlayerFile, PlayerReport, PlayerSanction } from "@/application/player-file";
import { SECTION_TITLE } from "@/components/game/section-title";
import { trophyReason } from "@/components/profile/trophy-reason";
import { daysBetween, parisDay } from "@/domain/competition";
import { SHOWN_REMINDER_FAMILIES } from "@/domain/reminders";
import { seasonName } from "@/domain/season";

import { messages } from "../../../messages.fr";
import { reportedWhat } from "../../ligues/reported-what";
import { dayLabel, momentLabel } from "../rows";
import { ModerationActions, StolenAccount } from "./player-actions";

const text = messages.adminPlayers.file;

/** The lines shown before « Voir n de plus ». */
const FIRST_LINES = 5;

type Line = { key: string; title: string; detail?: string; side?: ReactNode };

const Lines = ({ lines, label }: { lines: Line[]; label?: string }) => (
  <ul aria-label={label} className="divide-y divide-border">
    {lines.map(({ key, title, detail, side }) => (
      <li key={key} className="flex min-h-11 items-center justify-between gap-3 px-3 py-2.5">
        <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
          <span className="font-semibold">{title}</span>
          {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
        </span>
        {side}
      </li>
    ))}
  </ul>
);

/** A titled list: its first lines, then the rest on demand; a sentence when it is empty. */
function Block({ title, lines, empty }: { title: string; lines: Line[]; empty: string }) {
  const rest = lines.slice(FIRST_LINES);
  return (
    <section className="flex flex-col gap-2">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {lines.length === 0 ? (
        <p className="text-sm">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-2xl bg-card">
          <Lines label={title} lines={lines.slice(0, FIRST_LINES)} />
          {rest.length > 0 && (
            <details className="group border-t border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center font-bold group-open:hidden">
                {text.more(rest.length)}
              </summary>
              <Lines lines={rest} />
            </details>
          )}
        </div>
      )}
    </section>
  );
}

const joined = (parts: (string | false | null)[]) => parts.filter(Boolean).join(", ");

/** What the player plays: leagues, Manager teams, latest predictions, trophies. */
export function ActivityTab({ file }: { file: PlayerFile }) {
  return (
    <>
      <Block
        title={text.leagues}
        empty={text.noLeague}
        lines={file.leagues.map((l) => ({
          key: l.id,
          title: l.name,
          detail: joined([text.place(l.rank, l.memberCount), l.isOwner && text.owner]),
        }))}
      />
      <Block
        title={text.manager}
        empty={text.noManager}
        lines={file.managerTeams.map((t) => ({
          key: t.id,
          title: t.name,
          detail: joined([
            t.rank === null ? text.players(t.players) : text.place(t.rank, t.players),
            text.athletes(t.athletes),
            t.isOwner && text.owner,
          ]),
        }))}
      />
      <Block
        title={text.latest}
        empty={text.noPrediction}
        lines={file.predictions.map((p) => ({
          key: p.eventId,
          title: messages.events.name(p.discipline, p.gender),
          detail: p.competition,
          side:
            p.points === null ? (
              <span className="shrink-0 text-sm text-muted-foreground">{text.waiting}</span>
            ) : (
              <span
                className={`shrink-0 font-game text-lg font-bold tabular-nums ${p.points > 0 ? "text-success-text" : ""}`}
              >
                {text.gain(p.points)}
              </span>
            ),
        }))}
      />
      <Block
        title={text.trophies}
        empty={text.noTrophy}
        lines={file.trophies.map((t) => ({
          key: t.id,
          title: trophyReason(t),
          detail: text.season(seasonName(t.season)),
        }))}
      />
    </>
  );
}

/** What helps to answer a player who writes: how they sign in, what they receive. */
export function SupportTab({ file, now }: { file: PlayerFile; now: Date }) {
  const { player, support } = file;
  const words = text.support;
  const families = (on: boolean) =>
    SHOWN_REMINDER_FAMILIES.filter((f) => support.reminders[f] === on).map(
      (f) => messages.reminders.family[f].label,
    );
  const [on, off] = [families(true), families(false)];
  const rows = [
    [words.lastSignIn, support.lastSignInAt ? momentLabel(support.lastSignInAt, now) : words.never],
    [words.signIn, words.byEmail(support.emailConfirmed)],
    [
      words.notifications,
      support.notified
        ? joined([on.length > 0 && words.on(on), off.length > 0 && words.off(off)])
        : words.notificationsOff,
    ],
    [words.account, support.demo ? words.demo : words.real],
  ];
  return (
    <>
      <dl className="flex flex-col gap-2 rounded-2xl bg-card p-3.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="inline text-muted-foreground">{label} : </dt>
            <dd className="inline font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {player.isAdmin ? <AdminNote /> : <StolenAccount player={player} />}
    </>
  );
}

const AdminNote = () => (
  <p className="text-sm text-muted-foreground">{text.moderation.adminNote}</p>
);

function reportWords(r: PlayerReport): Pick<Line, "title" | "detail"> {
  const words = text.moderation;
  const day = dayLabel(r.lastAt);
  if (r.kind === "pseudo")
    return { title: words.pseudo(r.players), detail: words.pseudoReason(r.code, day) };
  if (r.kind === "league") return { title: words.league(r.league, r.players), detail: day };
  return {
    title: words.reaction(reportedWhat(r), r.players),
    detail: words.inLeague(r.league, day),
  };
}

const reportLine = (r: PlayerReport): Line => ({
  key: r.id,
  ...reportWords(r),
});

function sanctionLine(s: PlayerSanction): Line {
  const words = text.moderation;
  const state = s.running ? "running" : s.lifted ? "lifted" : "over";
  return {
    key: s.id,
    title:
      s.kind === "warning"
        ? words.warning
        : words.suspension(
            s.endsAt === null ? null : daysBetween(parisDay(s.startsAt), parisDay(s.endsAt)),
          ),
    detail: words.detail(
      dayLabel(s.startsAt),
      s.kind === "warning" ? null : words.state[state],
      s.reason,
    ),
  };
}

/** What was reported and what was decided, then what the admin can do. */
export function ModerationTab({ file }: { file: PlayerFile }) {
  const { player, reports, sanctions } = file;
  return (
    <>
      <Block
        title={text.moderation.title}
        empty={text.moderation.none}
        lines={[...reports.map(reportLine), ...sanctions.map(sanctionLine)]}
      />
      {/* Handled one by one in the queue of #1925; until then in « Ligues », the pseudo below. */}
      {reports.some((r) => r.kind !== "pseudo") && (
        <Link
          href="/admin/ligues"
          className="inline-flex min-h-11 items-center self-start font-bold underline"
        >
          {text.moderation.handle}
        </Link>
      )}
      {player.isAdmin ? (
        <AdminNote />
      ) : (
        <ModerationActions
          player={player}
          suspended={player.suspended}
          pseudoReported={reports.some((r) => r.kind === "pseudo")}
        />
      )}
    </>
  );
}
