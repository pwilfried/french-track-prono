import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, ONE_ATHLETE_TEAM, test } from "./manager-season";
import { skipFirstMercatoGuide } from "./first-mercato";
import { newPlayer, signUp } from "./players";

test("a participant bids secretly within the budget, changes and withdraws a bid", async ({
  browser,
  season,
}) => {
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const league = `Enchères ${tag}`;
  const first = `Enchère Une ${tag}`;
  const second = `Enchère Deux ${tag}`;
  const third = `Enchère Trois ${tag}`;
  const slugs = ["une", "deux", "trois", "quatre"].map((n) => `e2e-enchere-${n}-${tag}`);
  for (const [slug, name, price] of [
    [slugs[0], first, 30],
    [slugs[1], second, 20],
    [slugs[2], third, 10],
    [slugs[3], `Enchère Quatre ${tag}`, 10],
  ] as const) {
    sql(`insert into athletes (slug, name, country_code, gender, manager_price)
         values ('${slug}', '${name}', 'FRA', 'F', ${price})`);
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
         select id, '100 m', true from athletes where slug = '${slug}'`);
  }
  const owner = newPlayer("bid-owner");
  const rival = newPlayer("bid-rival");
  const ownerPage = await (await browser.newContext()).newPage();
  const rivalPage = await (await browser.newContext()).newPage();
  await skipFirstMercatoGuide(ownerPage);
  await skipFirstMercatoGuide(rivalPage);

  try {
    // Two participants in a league, before the mercato opens.
    await ownerPage.goto("/manager/creer");
    await signUp(ownerPage, owner);
    await ownerPage.waitForURL(/\/manager\/creer$/);
    await ownerPage.getByLabel("Nom de la ligue").fill(league);
    await chooseSeason(ownerPage, season);
    await createLeague(ownerPage);
    await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText(league);
    const code = sql(`select invite_code from manager_leagues where name = '${league}'`);
    await rivalPage.goto("/connexion?next=/manager");
    await signUp(rivalPage, rival);
    await rivalPage.waitForURL(/\/manager$/);
    await rivalPage.goto(`/manager/rejoindre?code=${code}`);
    await rivalPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
    await expect(rivalPage.getByRole("heading", { level: 1 })).toHaveText(league);

    const catalogue = `/manager/${sql(`select id from manager_leagues where name = '${league}'`)}/catalogue`;
    const search = `?q=${tag}`;
    await ownerPage.goto(catalogue + search);
    // Before the launch (#620): the band names the last one in, and no bid is possible.
    const band = ownerPage.getByRole("region", { name: "Avant le mercato" });
    await expect(band).toContainText("2 participants");
    await expect(band).toContainText(`${rival.pseudo} vient de rejoindre la ligue`);
    await expect(band).toContainText("les enchères s'ouvrent au lancement");
    await expect(ownerPage.getByRole("button", { name: "Enchérir" })).toHaveCount(0);

    // A team of one athlete is compliant: a participant may close their own mercato (#1166).
    sql(`update manager_leagues
         set rules = rules || '{"budget": 100}' || '${ONE_ATHLETE_TEAM}',
         mercato_opened_at = now() - interval '1 minute' where name = '${league}'`);

    // Bids on two athletes; below the price or over the budget is refused.
    await ownerPage.goto(catalogue + search);
    const budget = ownerPage.getByRole("region", { name: "Mon budget" });
    await expect(budget).toContainText("Disponible100 cr.");
    const firstCard = ownerPage.getByRole("article", { name: first });
    const secondCard = ownerPage.getByRole("article", { name: second });
    // The bid form stays folded behind « Enchérir » (#503); + and − move the amount by a credit.
    await firstCard.getByRole("button", { name: "Enchérir" }).click();
    const firstAmount = firstCard.getByLabel(`Mon offre sur ${first}, en crédits`);
    await expect(firstAmount).toHaveValue("30");
    await firstCard.getByRole("button", { name: "Monter mon offre d'un crédit" }).click();
    await expect(firstAmount).toHaveValue("31");
    await firstCard.getByRole("button", { name: "Baisser mon offre d'un crédit" }).click();
    await firstCard.getByRole("button", { name: "Baisser mon offre d'un crédit" }).click();
    await expect(firstAmount).toHaveValue("30");
    await firstAmount.fill("40");
    await firstCard.getByRole("button", { name: "Valider" }).click();
    await expect(firstCard.getByRole("status")).toBeVisible();
    await firstCard.getByRole("button", { name: "Fermer" }).click();
    await expect(firstCard).toContainText("Mon offre : 40 cr.");
    await expect(firstAmount).toBeHidden();
    await expect(budget).toContainText("Réservé40 cr.");

    await secondCard.getByRole("button", { name: "Enchérir" }).click();
    await secondCard.getByLabel(`Mon offre sur ${second}, en crédits`).fill("61");
    await secondCard.getByRole("button", { name: "Valider" }).click();
    await expect(secondCard.getByRole("alert")).toContainText("dépasseraient ton budget");
    await secondCard.getByLabel(`Mon offre sur ${second}, en crédits`).fill("60");
    await secondCard.getByRole("button", { name: "Valider" }).click();
    await expect(secondCard.getByRole("status")).toBeVisible();
    await secondCard.getByRole("button", { name: "Fermer" }).click();
    await expect(secondCard).toContainText("Mon offre : 60 cr.");
    await expect(budget).toContainText("Disponible0 cr.");

    // A change recomputes the reservation; a withdrawn bid frees its credits.
    await firstCard.getByRole("button", { name: "Modifier" }).click();
    await firstCard.getByLabel(`Mon offre sur ${first}, en crédits`).fill("35");
    await firstCard.getByRole("button", { name: "Valider" }).click();
    await expect(firstCard.getByRole("status")).toBeVisible();
    await firstCard.getByRole("button", { name: "Fermer" }).click();
    await expect(firstCard).toContainText("Mon offre : 35 cr.");
    await expect(budget).toContainText("Disponible5 cr.");
    await secondCard.getByRole("button", { name: "Modifier" }).click();
    await secondCard.getByRole("button", { name: "Retirer" }).click();
    await expect(secondCard.getByRole("status")).toBeVisible();
    await secondCard.getByRole("button", { name: "Fermer" }).click();
    await expect(secondCard).not.toContainText("Mon offre");
    await expect(budget).toContainText("Disponible65 cr.");
    await expect(budget.getByRole("list", { name: "Mes offres" })).toContainText(first);

    // While the round is open, no state of the bids against the others (#1606).
    await expect(budget).not.toContainText(/en tête|battue|Relancer|gagnée|perdue/);

    // The rival sees none of it: no bid, all of their budget.
    await rivalPage.goto(catalogue + search);
    const theirs = rivalPage.getByRole("region", { name: "Mon budget" });
    await expect(theirs).toContainText("Réservé0 cr.");
    await expect(theirs).toContainText("Aucune offre pour l'instant.");
    await expect(rivalPage.getByRole("article", { name: first })).not.toContainText("Mon offre");

    // The round closes (#423): each athlete goes to the best bid; the result shows in the budget.
    const rivalSecond = rivalPage.getByRole("article", { name: second });
    await rivalSecond.getByRole("button", { name: "Enchérir" }).click();
    await rivalSecond.getByLabel(`Mon offre sur ${second}, en crédits`).fill("30");
    await rivalSecond.getByRole("button", { name: "Valider" }).click();
    await expect(rivalSecond.getByRole("status")).toBeVisible();
    await rivalSecond.getByRole("button", { name: "Fermer" }).click();
    await expect(rivalSecond).toContainText("Mon offre : 30 cr.");
    sql(`update manager_leagues set mercato_opened_at = now() - interval '49 hours'
         where name = '${league}'`);
    sql(`select private.close_manager_rounds()`);

    // The first visit to the mercato after the close opens the reveal of the round, once (#604):
    // the player's cards face down, turned over, their tally, then every bid of the round. The
    // player comes from the league by its link, as on a phone: the browser keeps that answer (#1120).
    await ownerPage.goto(catalogue.replace(/\/catalogue$/, ""));
    await ownerPage.getByRole("link", { name: "Catalogue du mercato" }).first().click();
    await ownerPage.waitForURL(/\/tour\/1$/);
    await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText("L'heure de vérité");
    await expect(ownerPage.getByRole("article", { name: "Offre cachée" })).toContainText(
      "Ton offre : 35 cr",
    );
    await ownerPage.getByRole("button", { name: "Tout révéler" }).click();
    const won = ownerPage.getByRole("article", { name: `${first} : gagné` });
    await expect(won).toContainText("GAGNÉ");
    await expect(won).toContainText("35 crédits, à toi pour la saison");
    await expect(ownerPage.getByRole("region", { name: "Mon bilan du tour" })).toContainText(
      "Offres gagnées1/1",
    );
    await ownerPage.getByRole("button", { name: "Voir toutes les enchères du tour" }).click();
    await expect(
      ownerPage.getByRole("heading", { name: "Toutes les enchères du tour 1" }),
    ).toBeVisible();
    const rivalBid = ownerPage.getByRole("article", { name: second });
    await expect(rivalBid).toContainText("seule offre");
    await expect(rivalBid).toContainText(rival.pseudo);
    await expect(rivalBid).toContainText("30 cr.");
    // Back to the mercato of the next round, without the reveal again (#1120).
    await ownerPage.getByRole("button", { name: "Retour au mercato, tour suivant" }).click();
    await ownerPage.waitForURL(/\/catalogue$/);
    await expect(budget).toBeVisible();
    await expect(ownerPage).toHaveURL(/\/catalogue$/);
    // The league's link to the mercato does not open the reveal again either.
    await ownerPage.getByRole("link", { name: league }).first().click();
    await ownerPage.getByRole("link", { name: "Catalogue du mercato" }).first().click();
    await ownerPage.waitForURL(/\/catalogue$/);
    await expect(budget).toBeVisible();
    await ownerPage.goto(catalogue + search + "&libres=0");
    await expect(ownerPage).toHaveURL(/\/catalogue\?/);
    await expect(ownerPage.getByRole("link", { name: "Tour 1" })).toBeVisible();
    await expect(budget.getByRole("list", { name: "Déjà signés" })).toContainText(first);
    await expect(budget).toContainText("Dépensé35 cr.");
    await expect(budget).toContainText("Disponible65 cr.");
    await expect(budget).toContainText("Aucune offre pour l'instant.");
    // Once the round is closed, each bid says « gagnée » or « perdue » (#1606).
    await expect(budget.getByRole("list", { name: "Résultat du tour 1" })).toContainText("gagnée");
    // The taken athletes only show once the "Disponibles" filter is off (#1087).
    await expect(firstCard).toContainText("Recruté");
    await expect(firstCard.getByRole("button", { name: "Enchérir" })).toHaveCount(0);
    await rivalPage.goto(catalogue + search);
    await rivalPage.waitForURL(/\/tour\/1$/);
    await rivalPage.getByRole("button", { name: "Révéler la suivante" }).click();
    await expect(rivalPage.getByRole("article", { name: `${second} : gagné` })).toBeVisible();
    await rivalPage.goto(catalogue + search);
    await expect(theirs.getByRole("list", { name: "Déjà signés" })).toContainText(second);
    await expect(theirs).toContainText("Disponible70 cr.");

    // The mercato closes (#1166): the owner, whose team is compliant, closes their own mercato
    // with a bid under way; the rival, who spent everything, finishes the round. It closes at
    // once, the rival's mercato closes by itself, and with it the mercato of the league.
    const rivalId = sql(`select id from auth.users where email = '${rival.email}'`);
    sql(`insert into manager_awards (league_id, athlete_id, user_id, amount, round)
         select l.id, a.id, '${rivalId}', 70, 1 from manager_leagues l, athletes a
         where l.name = '${league}' and a.slug = '${slugs[3]}'`);
    await ownerPage.goto(catalogue + search);
    const thirdCard = ownerPage.getByRole("article", { name: third });
    await thirdCard.getByRole("button", { name: "Enchérir" }).click();
    await thirdCard.getByLabel(`Mon offre sur ${third}, en crédits`).fill("10");
    await thirdCard.getByRole("button", { name: "Valider" }).click();
    await expect(thirdCard.getByRole("status")).toBeVisible();
    await thirdCard.getByRole("button", { name: "Fermer" }).click();
    await expect(thirdCard).toContainText("Mon offre : 10 cr.");
    await budget.getByRole("button", { name: "J'ai fini mon mercato" }).click();
    await budget.getByRole("button", { name: "Oui, j'ai fini mon mercato" }).click();
    await expect(budget.getByText(/^Ton mercato est terminé/)).toBeVisible();
    await expect(thirdCard.getByRole("button", { name: "Modifier" })).toHaveCount(0);
    await rivalPage.goto(catalogue + search);
    await theirs.getByRole("button", { name: "J'ai fini ce tour" }).click();
    await theirs.getByRole("button", { name: "Oui, j'ai fini" }).click();
    // The rival did not bid in the last round: no card, but every bid of the round.
    await rivalPage.waitForURL(/\/tour\/2$/);
    // Closing the last round resolves every bid: on the shared preprod base the reveal page is
    // still on its loading screen after the default delay (run 51088653810), so wait longer (#2120).
    await expect(rivalPage.getByText("Tu n'as fait aucune offre pendant ce tour.")).toBeVisible({
      timeout: 60_000,
    });
    await rivalPage.getByRole("button", { name: "Voir toutes les enchères du tour" }).click();
    await expect(rivalPage.getByRole("article", { name: third })).toContainText(owner.pseudo);
    // The bid under way of the owner was resolved at the close of the round: its reveal opens.
    await ownerPage.goto(catalogue + search);
    await ownerPage.waitForURL(/\/tour\/2$/);
    await ownerPage.getByRole("button", { name: "Tout révéler" }).click();
    await expect(ownerPage.getByRole("article", { name: `${third} : gagné` })).toBeVisible();
    // After the last round, « back » goes to the team: the mercato is over (#1120).
    await ownerPage.getByRole("button", { name: "Voir toutes les enchères du tour" }).click();
    await ownerPage.getByRole("button", { name: "Retour au mercato, tour suivant" }).click();
    await ownerPage.waitForURL(/\/equipe$/);
    await ownerPage.goto(catalogue + search);
    await expect(budget.getByRole("status")).toContainText("Le mercato de cette ligue est clos");
    await expect(budget.getByRole("list", { name: "Déjà signés" })).toContainText(third);
    await expect(ownerPage.getByRole("button", { name: "Enchérir" })).toHaveCount(0);
    await rivalPage.goto(catalogue + search);
    await expect(theirs.getByRole("status")).toContainText("Le mercato de cette ligue est clos");

    // The mercato is over (#1089): the league links to it, read again round by round.
    await rivalPage.goto(catalogue.replace(/\/catalogue$/, ""));
    // Before matchday 1 (#1169): its countdown and the lineup to make, no more mercato banner.
    const matchday1 = rivalPage.getByRole("region", { name: /^Journée 1, / });
    await expect(matchday1.getByRole("timer")).toContainText("Verrouillage dans");
    await expect(matchday1).toContainText("Alignement à faire");
    await expect(matchday1.getByRole("link", { name: "Faire mon alignement" })).toHaveAttribute(
      "href",
      /\/alignement\//,
    );
    await expect(rivalPage.getByText("Mercato terminé.")).toHaveCount(0);
    await expect(rivalPage.getByRole("region", { name: "Mon équipe en bref" })).toBeVisible();
    await expect(rivalPage.getByRole("region", { name: "Calendrier" })).toBeVisible();
    await rivalPage
      .getByRole("region", { name: "Bilan du mercato" })
      .getByRole("link", { name: "Revoir le mercato" })
      .click();
    await rivalPage.waitForURL(/\/mercato$/);
    await expect(
      rivalPage.getByRole("heading", { name: "Toutes les enchères du tour 1" }),
    ).toBeVisible();
    await expect(rivalPage.getByRole("article", { name: second })).toContainText("30 cr.");
    await expect(rivalPage.getByRole("article", { name: third })).toHaveCount(0);
    await rivalPage
      .getByRole("navigation", { name: "Tours du mercato" })
      .getByRole("link", { name: "Tour 2" })
      .click();
    await rivalPage.waitForURL(/\/mercato\?tour=2$/);
    const lastRound = rivalPage.getByRole("article", { name: third });
    await expect(lastRound).toContainText(owner.pseudo);
    await expect(lastRound).toContainText("10 cr.");
  } finally {
    sql(`delete from manager_leagues where name = '${league}'`);
    sql(`delete from athletes where slug in ('${slugs.join("', '")}')`);
  }
});
