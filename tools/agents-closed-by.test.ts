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

  it("turns a closing keyword into « Part of » and leaves the rest of the body alone", () => {
    expect(lib("part_of_body", "Closes #1306\n\nFixes #2, see #3.\n")).toBe(
      "Part of #1306\n\nPart of #2, see #3.\nexit=0\n",
    );
    expect(lib("handled_by", lib("part_of_body", "Closes #1306\n"))).toContain("1306");
  });
});
