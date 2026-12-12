import { messages } from "@/app/messages.fr";
import type { NextAction } from "@/domain/home";

import { DismissibleHowItWorks } from "./dismissible-how-it-works";
import { FriendsBlock, type FriendsChallenge, type FriendsLeague } from "./friends-block";
import { MoreForYou, type LastResult } from "./more-for-you";
import { NextActionCard, type ActionCompetition } from "./next-action-card";

const text = messages.playerHome;

export type PlayerHomeProps = {
  pseudo: string;
  /** No prediction yet: « Bienvenue », the first-prediction card and the three steps. */
  isNew: boolean;
  now: Date;
  /** Null: nothing to predict and no competition to come, the card is left out. */
  action: NextAction<ActionCompetition> | null;
  competitionSlug: string;
  /** The scale, for « Comment ça marche ». */
  exactPoints: number;
  perfectPoints: number;
  /** « Toi et tes potes » (#1451); null without a league. */
  friends: { leagues: FriendsLeague[]; initialId: string | null } | null;
  /** « Battez FrenchTrack » (#674): the open challenge that locks first, else the last one. */
  challenge: FriendsChallenge | null;
  /** The last event the player scored, with what earned the points. */
  lastResult: LastResult | null;
  mercatoOpen: boolean;
  /** « Ma communauté » (#1451): one card. */
  community?: React.ReactNode;
  /** « Le saviez-vous ? » (#766). */
  funFact?: React.ReactNode;
  /** « Complète ton profil » (#540); left out when the profile is complete. */
  completeProfile?: React.ReactNode;
};

/**
 * The signed-in player's home (#1451): a greeting, then four blocks, « À jouer », « Toi et tes
 * potes », « Le saviez-vous ? » and « Ma communauté », and « Plus pour toi » folded. A new player
 * also gets the profile to complete and « Comment ça marche », once. From 1024 px (#990) it splits
 * in two columns in the same order: what to play and the friends on the left, the rest on the
 * right; below, the two columns stack.
 */
export function PlayerHome(props: PlayerHomeProps) {
  const { pseudo, isNew, now, action, competitionSlug, friends } = props;
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-col gap-5">
        <h1 className="text-lg font-bold text-muted-foreground">{text.hello(pseudo, isNew)}</h1>
        {action ? (
          <NextActionCard
            action={action}
            firstPrediction={isNew}
            competitionSlug={competitionSlug}
            now={now}
          />
        ) : null}
        {props.completeProfile}
        {isNew ? (
          <DismissibleHowItWorks
            exactPoints={props.exactPoints}
            perfectPoints={props.perfectPoints}
          />
        ) : null}
        <FriendsBlock
          leagues={friends?.leagues ?? null}
          initialId={friends?.initialId ?? null}
          challenge={props.challenge}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        {props.funFact}
        {props.community}
        <MoreForYou lastResult={props.lastResult} mercatoOpen={props.mercatoOpen} />
      </div>
    </div>
  );
}
