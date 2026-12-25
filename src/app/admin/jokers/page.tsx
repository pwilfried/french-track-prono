import { JokerBoard } from "@/components/admin/joker-board";
import { ErrorNotice } from "@/components/error-notice";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import type { JokerGame } from "@/domain/league-jokers";
import { seasonName } from "@/domain/season";

import { currentSeason } from "../../competition";
import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { setJokerActiveAction } from "./actions";
import { boardHref, gameOfSlug } from "./cards";
import { loadJokers } from "./load";

const text = messages.leagueJokers;
const GAMES: JokerGame[] = ["predictions", "manager"];
const TAB_PREFIX = "joker-game";
const PANEL = "joker-panel";

/**
 * Back-office › Jokers (#1090, #1312): the catalogue of a game with the figures of the season. The
 * admin turns a joker on, one at a time: it joins the cards to choose from, no league changes.
 */
export default async function JokersPage({
  searchParams,
}: {
  searchParams: Promise<{ jeu?: string }>;
}) {
  const { client } = await adminOnly();
  const game = gameOfSlug((await searchParams).jeu) ?? "predictions";
  const [jokers, season] = await Promise.all([loadJokers(client, game), currentSeason()]);

  return (
    <AdminShell title={text.adminTitle} section="jokers">
      <p className="text-sm text-muted-foreground">{text.adminSubtitle(seasonName(season))}</p>
      <ViewTabs
        label={text.adminTabsLabel}
        tabs={GAMES.map((id) => ({ id, label: text.adminTabs[id], href: boardHref(id) }))}
        selected={game}
        idPrefix={TAB_PREFIX}
        panelId={PANEL}
      />
      <div id={PANEL} {...tabPanelProps(GAMES.length, TAB_PREFIX, game)}>
        {jokers ? (
          <JokerBoard
            // The notice of a game does not follow to the other one.
            key={game}
            off={jokers.off}
            on={jokers.on}
            stopped={jokers.stopped}
            watch={jokers.watch}
            setActive={setJokerActiveAction.bind(null, game)}
          />
        ) : (
          <ErrorNotice retryHref={boardHref(game)} message={messages.errors.JOKERS_UNAVAILABLE} />
        )}
      </div>
    </AdminShell>
  );
}
