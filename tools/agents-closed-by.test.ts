import { execFileSync } from "node:child_process";

import { describe, expect, it } from "vitest";

const closedBy = (bodies: string) =>
  execFileSync("bash", ["-c", ". ci/agents/lib.sh && closed_by"], {
    encoding: "utf8",
    input: bodies,
    env: { ...process.env, GITHUB_REPOSITORY: "owner/repo" },
  })
    .split("\n")
    .filter(Boolean);

describe("closed_by (ci/agents/lib.sh)", () => {
  it("lists the issues the PR bodies close, once each", () => {
    expect(closedBy("Closes #550\n\nfixes #12 and Resolved #7\nCloses #550\n")).toEqual([
      "12",
      "550",
      "7",
    ]);
  });

  it("ignores the issues a PR only refers to", () => {
    expect(closedBy("Refs #554, see #560\n")).toEqual([]);
  });
});

const lib = (fn: string, input: string) =>
  execFileSync("bash", ["-c", `. ci/agents/lib.sh && ${fn}; echo "exit=$?"`], {
    encoding: "utf8",
    input,
    env: { ...process.env, GITHUB_REPOSITORY: "owner/repo" },
  });

describe("unfinished work keeps the issue open (#1577)", () => {
  it("counts a PR that is only « Part of » an issue as working on it", () => {
    expect(lib("handled_by", "Part of #1306\n\nCloses #12\nRefs #7\n")).toBe("12\n1306\nexit=0\n");
  });

  it("sees work left undone in an agent's summary", () => {
    for (const summary of [
      "- [ ] **Pas encore fait dans #1306** : la pastille rouge",
      "RESTE À FAIRE : la vue duel",
      "Dupliquer : pas fait, attend #1305.",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=0");
    }
  });

  it("does not see undone work in a finished summary or in a list of attacks", () => {
    for (const summary of [
      "Ce qui change : l'onglet Engagés. Test écrit d'abord. Pas vérifié : le rendu sur iPhone.",
      "- [ ] attaque sans connexion : repoussée (pgTAP)",
      // #1653: a summary that quotes the rule, in backticks, has nothing left to do.
      "- **AGENTS.md** : la règle `RESTE À FAIRE (après #m)` est ajoutée sous la règle `RESTE À FAIRE`.",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=1");
    }
  });

  // #1672: the ui-shots workflow takes the screenshots on every PR, so they are never work left.
  it("does not count screenshots alone as work left undone", () => {
    for (const summary of [
      "RESTE À FAIRE : captures 390 px clair et sombre",
      "Ce qui change : la fiche.\nRESTE À FAIRE : les captures d'écran mobile (390 px) en mode sombre.",
      "- Screenshots 390 px (light and dark): pas encore fait.",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=1");
    }
  });

  it("still sees work left when screenshots come with real work", () => {
    for (const summary of [
      "RESTE À FAIRE : captures 390 px clair et sombre, et la vue duel",
      "RESTE À FAIRE : captures 390 px clair et sombre\nRESTE À FAIRE (après #1305) : dupliquer",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=0");
    }
  });

  // #1795: the v0.51 summaries that left nothing to do, verbatim (issues #1776, #1753, #1754).
  it("does not count a line that says nothing is left, or only what ui-shots and the CI do", () => {
    for (const summary of [
      "RESTE À FAIRE : rien.",
      "RESTE À FAIRE : aucun",
      "RESTE À FAIRE : néant.",
      "- **Pas fait** : rien.",
      "Pas fait : la capture 390 px clair et sombre. `ui-shots` la fournit sur la PR.",
      "RESTE À FAIRE : captures non produites par moi (`ui-shots` les fournit). Les tests Storybook et e2e n'ont pas tourné ici (la CI les passe).",
      "Pas fait : les tests pgTAP et e2e, que la CI lance sur la PR.",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=1");
    }
  });

  it("still sees real work next to « rien », the screenshots or the CI", () => {
    for (const summary of [
      "RESTE À FAIRE : rien côté base, mais la vue duel.",
      "RESTE À FAIRE : les tests e2e du parcours duel",
      "RESTE À FAIRE : les tests e2e. La CI est verte.",
      "Pas fait : la capture 390 px. La vue duel.",
      "RESTE À FAIRE : captures non produites par moi. Les tests Storybook n'ont pas tourné ici (la CI les passe). La vue duel.",
      "RESTE À FAIRE :\n- la vue duel",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=0");
    }
  });

  // #1686: the summary of #1672 (run 49519806185), verbatim, quoted the rule between « » and
  // turned « Closes #1672 » into « Part of #1672 ».
  it("does not count a line that quotes the rule between quotation marks", () => {
    const summary = [
      "**Ce qui change**",
      "- `ci/agents/lib.sh` : `unfinished` lit maintenant le résumé ligne par ligne. Une ligne « reste à faire / pas (encore) fait » qui parle de captures (`captur…`, `screenshot…`) et dont tous les autres mots relèvent des captures (390 px, clair, sombre, mobile, mode, écran, mots outils…) ne compte plus. Si un autre mot reste (« la vue duel »), ou si une autre ligne porte du vrai travail, l'issue garde `Part of #n`.",
      "- `AGENTS.md` (« Quand tu tournes là-bas ») : les captures ne sont jamais un `RESTE À FAIRE`, puisque `ui-shots` les fournit.",
      "",
      "**Le test d'abord** : dans `tools/agents-closed-by.test.ts`, j'ai ajouté deux tests. Le premier vérifie qu'avec « RESTE À FAIRE : captures 390 px clair et sombre » (et deux autres façons de l'écrire, dont une en anglais) l'issue garde `Closes #n`. Le second vérifie que des captures mêlées à du vrai travail, sur la même ligne ou sur une autre, donnent `Part of #n`. Le premier test a échoué avant le changement, puis est passé au vert.",
      "",
      "**Refactor** : rien à ranger, `without_code` est réutilisé tel quel.",
      "",
      "**Ce qui passe** : les 272 tests de `tools/` passent, ainsi que lint, typecheck, prettier et shellcheck.",
      "",
      "**Ce qui n'est pas vérifié** : je n'ai pas fait tourner `after-agent.sh` de bout en bout sur un vrai résumé d'agent. La liste des mots acceptés est volontairement courte : si une ligne de captures contient un mot qu'elle ne connaît pas, l'issue reste ouverte (`Part of #n`), comme aujourd'hui.",
    ].join("\n");
    expect(lib("unfinished", summary)).toContain("exit=1");
    expect(
      lib("unfinished", 'La règle "RESTE À FAIRE : …" et “pas encore fait” sont citées.'),
    ).toContain("exit=1");
  });

  it("keeps « Closes » for a summary that quotes the « label : pas fait » form (#1686)", () => {
    const summary = [
      "**Ce qui change**",
      "",
      "- `ci/agents/lib.sh` : nouvelle fonction `left_lines`. Elle ne garde que deux sortes de lignes :",
      "  - celles qui commencent par « RESTE À FAIRE » ou « Pas (encore) fait », après une puce, une case ou du gras éventuels ;",
      "  - celles écrites sous la forme « étiquette : pas fait ».",
      "",
      "- Une vraie ligne `RESTE À FAIRE : la vue « duel »`, la forme en gras avec `(après #1305)`, et « Dupliquer « la ligue » : pas fait » gardent `Part of #n`.",
      "",
      "- Je n'ai pas fait tourner `after-agent.sh` de bout en bout sur un vrai run.",
      'La forme "Dupliquer : pas fait" et “étiquette : pas encore fait” sont citées.',
    ].join("\n");
    expect(lib("unfinished", summary)).toContain("exit=1");
  });

  it("still sees work left on a « RESTE À FAIRE » line that quotes something", () => {
    for (const summary of [
      "RESTE À FAIRE : la vue « duel »",
      "- **RESTE À FAIRE (après #1305)** : le bouton « Dupliquer »",
      "Dupliquer « la ligue » : pas fait, attend #1305.",
    ]) {
      expect(lib("unfinished", summary), summary).toContain("exit=0");
    }
  });

  it("turns a closing keyword into « Part of » and leaves the rest of the body alone", () => {
    expect(lib("part_of_body", "Closes #1306\n\nFixes #2, see #3.\n")).toBe(
      "Part of #1306\n\nPart of #2, see #3.\nexit=0\n",
    );
    expect(lib("handled_by", lib("part_of_body", "Closes #1306\n"))).toContain("1306");
  });
});
