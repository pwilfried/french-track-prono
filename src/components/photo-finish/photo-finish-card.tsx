import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { PlayerHead } from "@/components/game/player-head";
import type { PhotoFinishView } from "@/application/photo-finish";
import type { Outfit } from "@/domain/outfit";
import type { Podium } from "@/domain/podium-draft";
import type { Verdict } from "@/domain/photo-finish";

const text = messages.photoFinish;

/** The room left to the runner in front, up to the finish line, in percent of the lane. */
const LANE_REACH = 72;

/** A lane of the track: the head of the player stands at their points, on the scale of the leader. */
function Lane({
  pseudo,
  points,
  scale,
  outfit,
  me,
}: {
  pseudo: string;
  points: number;
  scale: number;
  outfit: Outfit;
  me: boolean;
}) {
  const at = scale > 0 ? Math.max(0, points) / scale : 0;
  return (
    <li
      aria-label={text.lane(pseudo, points)}
      className="relative h-[84px] border-b border-white/60 px-4 pt-2 last:border-b-0"
    >
      <span className="block max-w-[60%] truncate text-sm font-bold text-white">
        {me ? text.me : pseudo}
      </span>
      <span
        className="absolute top-9"
        style={{ left: `calc(1rem + (100% - 7rem) * ${(at * LANE_REACH) / 100})` }}
      >
        {/* The points run with the head, as they did on the bib. */}
        <span className="flex items-center gap-2">
          <PlayerHead outfit={outfit} size={40} mine={me} />
          <span className="font-game text-2xl font-black text-white tabular-nums">{points}</span>
        </span>
      </span>
    </li>
  );
}

/** The track: two lanes on the scale of the points, a finish line on the right. */
function Track({
  viewer,
  target,
}: {
  viewer: { pseudo: string; points: number; outfit: Outfit };
  target: { pseudo: string; points: number; outfit: Outfit };
}) {
  const scale = Math.max(viewer.points, target.points, 1);
  return (
    <div className="relative overflow-hidden bg-game-tartan">
      <ol className="flex flex-col">
        <Lane
          pseudo={target.pseudo}
          points={target.points}
          scale={scale}
          outfit={target.outfit}
          me={false}
        />
        <Lane
          pseudo={viewer.pseudo}
          points={viewer.points}
          scale={scale}
          outfit={viewer.outfit}
          me
        />
      </ol>
      <span
        aria-hidden="true"
        className="absolute inset-y-0 right-[8%] w-5 bg-[conic-gradient(var(--game-finish)_25%,var(--game-lane)_0_50%,var(--game-finish)_0_75%,var(--game-lane)_0)] bg-[length:20px_20px]"
      />
    </div>
  );
}

function sentenceOf(
  verdict: Verdict,
  leads: boolean,
  target: string,
  names: Record<string, string>,
): string | null {
  if (verdict.kind === "decided") {
    return verdict.viewerAhead ? text.decidedAhead(target) : text.decidedBehind(target);
  }
  if (verdict.kind === "frozen") return text.frozen(target);
  if (verdict.kind === "gap") return text.unsure;
  const name = (id: string) => names[id] ?? "";
  const conditions = [
    verdict.viewer === "wins"
      ? text.winsViewer(name(verdict.viewerFirst))
      : verdict.viewer === "perfect"
        ? text.perfectViewer
        : null,
    verdict.target
      ? verdict.target.condition === "misses"
        ? text.missesTarget(name(verdict.target.athlete))
        : text.notWinsTarget(name(verdict.target.athlete))
      : null,
  ].filter((c): c is string => c !== null);
  return `${text.ifLead(leads)} ${conditions.join(" et que ")}.`;
}

function Podiums({
  viewer,
  target,
  targetPseudo,
  names,
}: {
  viewer: Podium;
  target: Podium;
  targetPseudo: string;
  names: Record<string, string>;
}) {
  const steps = [
    [1, "first"],
    [2, "second"],
    [3, "third"],
  ] as const;
  const name = (id: string) => names[id] ?? "";
  return (
    <table className="w-full table-fixed overflow-hidden rounded-card bg-game-card text-left text-sm ring-1 ring-game-edge">
      <caption className="sr-only">{text.podiumsLabel}</caption>
      <thead>
        <tr className="border-b border-game-edge text-game-ink-soft">
          <th scope="col" className="w-9 p-2">
            <span className="sr-only">{text.podiumsLabel}</span>
          </th>
          <th scope="col" className="p-2 font-semibold">
            {text.me}
          </th>
          <th scope="col" className="truncate p-2 font-semibold">
            {targetPseudo}
          </th>
        </tr>
      </thead>
      <tbody>
        {steps.map(([step, key]) => (
          <tr key={step} className="border-b border-game-edge last:border-b-0">
            <th scope="row" className="p-2 font-game text-xl font-black">
              {text.place(step)}
            </th>
            <td className="break-words p-2 font-bold">{name(viewer[key])}</td>
            <td className="break-words p-2 text-game-ink-soft">{name(target[key])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * « Il me faut quoi pour gagner ? » (#1839): the player and the one just ahead of them (the first
 * with the second) on the points of the evening, drawn to the scale of the points, and what the
 * last final must give for them to end ahead. Once the final is settled, the real points replace it.
 */
export function PhotoFinishCard({
  view,
  names,
  rankingHref,
}: {
  view: PhotoFinishView;
  /** The athletes of the final by id. */
  names: Record<string, string>;
  rankingHref: string;
}) {
  if (view.kind === "settled") {
    const gap = Math.abs(view.viewer.points - view.target.points);
    const title =
      gap === 0 ? text.settledTied : view.viewerAhead ? text.settledAhead : text.settledBehind;
    return (
      <div className="flex flex-col gap-4">
        <Track
          viewer={{ ...view.viewer, outfit: view.viewerOutfit }}
          target={{ ...view.target, outfit: view.targetOutfit }}
        />
        <div className="flex flex-col gap-3 px-4">
          <h3 className="font-game text-3xl leading-none font-black uppercase">{title}</h3>
          <p>{text.settledText(gap, view.viewerAhead, view.target.pseudo)}</p>
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-card bg-game-card p-3 ring-1 ring-game-edge">
              <dt className="text-sm text-game-ink-soft">{text.onFinal}</dt>
              <dd className="font-game text-3xl font-black text-game-win-text">
                {text.gain(view.viewer.gain)}
              </dd>
            </div>
            <div className="rounded-card bg-game-card p-3 ring-1 ring-game-edge">
              <dt className="truncate text-sm text-game-ink-soft">{view.target.pseudo}</dt>
              <dd className="font-game text-3xl font-black">{text.gain(view.target.gain)}</dd>
            </div>
          </dl>
          <Link
            href={rankingHref}
            className="flex min-h-11 items-center justify-center rounded-card bg-game-action px-4 font-game text-lg font-black text-white uppercase shadow-[0_4px_0_var(--game-action-shadow)]"
          >
            {text.seeRanking}
          </Link>
        </div>
      </div>
    );
  }

  const { duel } = view;
  const title =
    duel.verdict.kind === "decided" ? text.decided : text.headline(duel.gap, duel.viewerLeads);
  const sentence = sentenceOf(duel.verdict, duel.viewerLeads, duel.target.pseudo, names);
  return (
    <div className="flex flex-col gap-4">
      <Track
        viewer={{ ...duel.viewer, outfit: view.viewerOutfit }}
        target={{ ...duel.target, outfit: view.targetOutfit }}
      />
      <div className="flex flex-col gap-3 px-4">
        <h3 className="font-game text-3xl leading-none font-black uppercase">{title}</h3>
        {duel.verdict.kind === "decided" && (
          <p className="font-bold">{text.headline(duel.gap, duel.viewerLeads)}</p>
        )}
        {sentence && <p>{sentence}</p>}
        {view.viewerPodium && view.targetPodium && (
          <Podiums
            viewer={view.viewerPodium}
            target={view.targetPodium}
            targetPseudo={duel.target.pseudo}
            names={names}
          />
        )}
        <p className="text-sm text-game-ink-soft">{text.caption}</p>
      </div>
    </div>
  );
}
