import Link from "next/link";

import type { MyEvening, MyFinal, PlayScope } from "@/application/my-predictions";
import { messages } from "@/app/messages.fr";
import { myPredictionsHref } from "@/components/my-predictions/href";
import { EveningCard, OutsideLeagues, PodiumGaps } from "@/components/my-predictions/to-play";
import type { Animal as AnimalName } from "@/domain/band";
import type { ChampionshipHomeCard } from "@/domain/championship-home";
import type { EveningCard as EveningCardData } from "@/domain/evening-card";
import type { NextAction } from "@/domain/home";
import type { ManagerTodo } from "@/domain/manager-home-todo";
import { HomeInstallCard } from "@/components/shell/install-prompt";

import { ChampionshipCard } from "./championship-card";
import { DismissibleHowItWorks } from "./dismissible-how-it-works";
import { type HomeExpress, ManagerTodoBlock } from "./manager-todo";
import { FriendsBlock, type FriendsChallenge, type FriendsLeague } from "./friends-block";
import { NextActionCard, type ActionCompetition } from "./next-action-card";
import { MorningRecap } from "./morning-recap";
import { ShareEvening } from "./share-evening";

const text = messages.playerHome;

export type PlayerHomeProps = {
  pseudo: string;
  /** No prediction yet: « Bienvenue », the first-prediction card and the three steps. */
  isNew: boolean;
  now: Date;
  /** Null: nothing to predict and no competition to come, the card is left out. */
  action: NextAction<ActionCompetition> | null;
  competitionSlug: string;
  /**
   * The next evening of « Mes pronos » (#1445), shown as « À jouer » in place of the next action
   * (#1495); `others` counts the open finals outside it. Null: the next action card.
   */
  evening?: {
    evening: MyEvening;
    others: number;
    scope: PlayScope;
    /** My podiums an athlete left, to complete (#3050). */
    gaps?: MyFinal[];
  } | null;
  /** « Partager ma soirée » (#1353): the results of the player's evening are in, tonight or last night. */
  shareEvening?: boolean;
  /** « Hier soir » (#805): the player's evening of yesterday, scored; shown above everything. */
  morningRecap?: EveningCardData | null;
  /** The animal of the discipline of the best shot of « Hier soir »; the hare by default. */
  morningRecapAnimal?: AnimalName;
  /** The scale, for « Comment ça marche ». */
  exactPoints: number;
  perfectPoints: number;
  /** « Manager » (#1988): what waits in the player's Manager leagues; empty hides the block. */
  managerTodo?: ManagerTodo[];
  /** The open Manager express evening (#2042): a line of « Manager », for every player. */
  managerExpress?: HomeExpress | null;
  /** The games of the championship (#2345); null: neither card nor title. */
  championship?: ChampionshipHomeCard | null;
  /** « Toi et tes potes » (#1451); null without a league. */
  friends: { leagues: FriendsLeague[]; initialId: string | null } | null;
  /** « Battez FrenchTrack » (#674): the open challenge that locks first, else the last one. */
  challenge: FriendsChallenge | null;
  /** « Ma communauté » (#1451): one card. */
  community?: React.ReactNode;
  /** « Le saviez-vous ? » (#766). */
  funFact?: React.ReactNode;
  /** « Complète ton profil » (#540); left out when the profile is complete. */
  completeProfile?: React.ReactNode;
  /**
   * The red card of a suspended player (#2387), in place of the greeting and of all that is to
   * play; for good, the player left the rankings: no league either.
   */
  suspension?: { card: React.ReactNode; forGood: boolean } | null;
  /** « Te revoilà en piste » (#2387), once, under the greeting. */
  welcomeBack?: React.ReactNode;
};

/**
 * The signed-in player's home (#1451): a greeting, then four blocks, « À jouer », « Toi et tes
 * potes », « Le saviez-vous ? » and « Ma communauté ». A new player
 * also gets the profile to complete and « Comment ça marche », once. From 1024 px (#990) it splits
 * in two columns in the same order: what to play and the friends on the left, the rest on the
 * right; below, the two columns stack.
 */
export function PlayerHome(props: PlayerHomeProps) {
  const { pseudo, isNew, now, action, competitionSlug, friends, suspension } = props;
  const recap = props.morningRecap ? (
    <MorningRecap card={props.morningRecap} animal={props.morningRecapAnimal ?? "lievre"} />
  ) : props.shareEvening ? (
    <ShareEvening />
  ) : null;
  const others = (
    <div className="flex min-w-0 flex-col gap-5">
      {props.funFact}
      {props.community}
    </div>
  );
  if (suspension) {
    return (
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-5">
          {suspension.card}
          {recap}
          {friends && !suspension.forGood ? (
            <FriendsBlock
              leagues={friends.leagues}
              initialId={friends.initialId}
              challenge={props.challenge}
            />
          ) : null}
        </div>
        {others}
      </div>
    );
  }
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="flex min-w-0 flex-col gap-5">
        <h1 className="text-lg font-bold text-muted-foreground">{text.hello(pseudo, isNew)}</h1>
        {props.welcomeBack}
        {recap}
        {props.evening ? (
          <div className="flex flex-col gap-2">
            <PodiumGaps finals={props.evening.gaps ?? []} />
            <EveningCard
              evening={props.evening.evening}
              now={now}
              scope={props.evening.scope}
              compact
            />
            {!props.evening.scope.free && <OutsideLeagues outside={props.evening.scope.outside} />}
            {props.evening.others > 0 ? (
              <Link
                href={myPredictionsHref("todo")}
                className="inline-flex min-h-11 items-center self-center text-sm font-bold underline underline-offset-4"
              >
                {text.evening.others(props.evening.others)}
              </Link>
            ) : null}
          </div>
        ) : action ? (
          <NextActionCard
            action={action}
            firstPrediction={isNew}
            competitionSlug={competitionSlug}
            now={now}
          />
        ) : null}
        <HomeInstallCard />
        {props.completeProfile}
        {isNew ? (
          <DismissibleHowItWorks
            exactPoints={props.exactPoints}
            perfectPoints={props.perfectPoints}
          />
        ) : null}
        <ManagerTodoBlock
          todos={props.managerTodo ?? []}
          now={now}
          express={props.managerExpress ?? null}
        />
        {props.championship ? <ChampionshipCard card={props.championship} now={now} /> : null}
        <FriendsBlock
          leagues={friends?.leagues ?? null}
          initialId={friends?.initialId ?? null}
          challenge={props.challenge}
        />
      </div>
      {others}
    </div>
  );
}
