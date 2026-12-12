import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { EventSummary } from "@/domain/event";
import { cn } from "@/lib/utils";

import { homeCard, homeHeading } from "./home-styles";

const text = messages.playerHome;

const link =
  "inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4";

export type LastResult = { event: EventSummary; points: number; exact: number; onPodium: number };

/**
 * « Plus pour toi » (#1451): folded rows (52 px), the last result and the Manager; a row opened
 * shows one sentence and a link. The last result is left out when there is none.
 */
export function MoreForYou({
  lastResult,
  mercatoOpen,
}: {
  lastResult: LastResult | null;
  mercatoOpen: boolean;
}) {
  return (
    <section aria-labelledby="more-for-you" className={cn(homeCard, "flex flex-col gap-1")}>
      <h2 id="more-for-you" className={cn(homeHeading, "mb-1")}>
        {text.more.title}
      </h2>
      {lastResult ? (
        <Row label={text.more.lastResult} value={text.lastResult.points(lastResult.points)}>
          <p className="text-sm [overflow-wrap:anywhere]">
            {text.lastResult.line(
              messages.events.name(lastResult.event.discipline, lastResult.event.gender),
              text.lastResult.detail(
                lastResult.exact,
                lastResult.onPodium,
                lastResult.event.gender,
              ),
            )}
          </p>
          <Link href={`/epreuves/${lastResult.event.slug}`} className={link}>
            {text.lastResult.see}
          </Link>
        </Row>
      ) : null}
      <Row label={text.more.manager} value={mercatoOpen ? text.more.mercato : null}>
        <p className="text-sm">{mercatoOpen ? text.manager.mercato : messages.manager.slogan}</p>
        <Link href="/manager" className={link}>
          {text.manager.open}
        </Link>
      </Row>
    </section>
  );
}

function Row({
  label,
  value,
  children,
}: {
  label: string;
  value: string | null;
  children: React.ReactNode;
}) {
  return (
    <details className="group border-b border-border last:border-b-0">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate font-bold">{label}</span>
        {value ? (
          <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{value}</span>
        ) : null}
        <span
          aria-hidden="true"
          className="shrink-0 text-xs transition-transform group-open:rotate-180 motion-reduce:transition-none"
        >
          ▼
        </span>
      </summary>
      <div className="flex flex-col gap-1 pb-3">{children}</div>
    </details>
  );
}
