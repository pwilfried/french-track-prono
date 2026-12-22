import { getPushState } from "@/application/admin-push";
import { UseCaseError } from "@/application/errors";
import { ErrorNotice } from "@/components/error-notice";
import { TIME_ZONE } from "@/domain/competition";
import { createSupabaseAdminPushRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { CommunityTabs } from "../community-tabs";
import { PushComposer } from "./push-composer";

const text = messages.adminPush;
const when = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/** The free push notification of the admin (#1330): write, choose who, preview, send (cancellable). */
export default async function AdminPushPage() {
  const { client } = await adminOnly();
  let loaded: Awaited<ReturnType<ReturnType<typeof getPushState>["execute"]>> | "error";
  try {
    loaded = await getPushState({ push: createSupabaseAdminPushRepository(client) }).execute({
      history: 10,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    loaded = "error";
  }

  return (
    <AdminShell title={text.title} section="push">
      <CommunityTabs selected="push" />
      {loaded === "error" ? (
        <ErrorNotice
          retryHref="/admin/communaute/push"
          message={messages.errors.PUSH_UNAVAILABLE}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{text.remaining(loaded.state.remaining)}</p>
          <PushComposer
            remaining={loaded.state.remaining}
            lastAnnouncement={loaded.state.lastAnnouncement}
            leagues={loaded.targets.leagues}
            competitions={loaded.targets.competitions}
          />
          <section
            aria-labelledby="push-history"
            className="flex flex-col gap-3 rounded-card border border-border bg-card p-3"
          >
            <h2 id="push-history" className="text-sm font-bold text-muted-foreground">
              {text.historyTitle}
            </h2>
            {loaded.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">{text.historyNone}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {loaded.history.map((send) => (
                  <li
                    key={send.id}
                    className="flex flex-col gap-1 rounded-xl bg-muted/60 px-3 py-2"
                  >
                    <strong className="break-words text-sm">{send.title}</strong>
                    <span className="break-words text-sm">{send.message}</span>
                    <span className="text-sm text-muted-foreground">
                      {when.format(new Date(send.sendAt))}, {text.historyTarget[send.target]}
                      {send.test ? `, ${text.historyTest}` : ""}
                    </span>
                    <span className="font-game text-sm tabular-nums">
                      {send.cancelled
                        ? text.historyCancelled
                        : `${text.received(send.received)}, ${text.failed(send.failed)}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </AdminShell>
  );
}
