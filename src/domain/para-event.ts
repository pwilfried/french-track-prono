// A para event (wheelchair, T54, F41, « handisport »…) is never the ordinary discipline (#2918):
// « 1500m Wheelchair » read as the 1500 m would enter its athletes in the wrong race.

import { plain } from "./start-list-import";

/** The classes of World Para Athletics: T or F, then 11-13, 20, 31-38, 40-47, 51-57, 61-64, 71-72. */
const NUMBER = String.raw`(?:1[1-3]|20|3[1-8]|4[0-7]|5[1-7]|6[1-4]|7[12])[ab]?(?![\d:])(?:[/-][tf]?\d{2})*`;
const SEX = String.raw`(?:wom[ae]n|m[ae]n|mixed|mixtes?|hommes?|femmes?|dames?|messieurs)`;
/** « F » apart from its number may be the sex (« 100m F 20:15 »): a class only at the end of a title. */
const TITLE_END = String.raw`(?=\W*(?:$|${SEX}\b|finals?\b|finales?\b))`;
const CLASS = String.raw`t[ .-]{0,3}${NUMBER}|f[.-]?${NUMBER}|f[ .-]{1,3}${NUMBER}${TITLE_END}`;
const WORDS = [
  String.raw`para(?:lymp\w*|[ -]?ath\w*|[ -]?sport\w*)?`,
  "wheel[ -]?chairs?",
  "fauteuils?",
  "handi(?:[ -]?sports?|cap(?:s|ped|ee?s?)?)?",
  "seated",
  "universal",
  "(?:frame|race)[ -]?run(?:ning|ners?)",
  "ambulatory",
  "ambulants?",
  "amputee?s?",
  "visually[ -]impaired",
  "blind",
  "(?:mal|non)[ -]?voyant(?:e?s?)",
  String.raw`deficien\w* visuel\w*`,
  "sports? adaptes?",
];
const PARA = new RegExp(String.raw`\b(?:${WORDS.join("|")}|${CLASS})\b`, "g");

/** A title without accents, case, long dashes nor double spaces. */
export const titleKey = (title: string): string =>
  plain(title)
    .replace(/\p{Pd}/gu, "-")
    .replace(/\s+/g, " ");

/** Whether an event title names a para event. */
export const isParaEvent = (title: string): boolean => titleKey(title).search(PARA) >= 0;

/** The words of a title left once its para categories are taken out. */
export const withoutPara = (title: string): string => titleKey(title).replace(PARA, " ");

const SEX_OR_FINAL = new RegExp(String.raw`\b(?:${SEX}|finals?|finales?)\b`, "g");

/**
 * Whether a line says nothing but a para category, with a sex or « final » (« T54 Women »): the
 * heading of an event. A name or a footer that holds such a word (« BLIND Lea ») is not one.
 */
export const isParaHeading = (line: string): boolean =>
  isParaEvent(line) && !/[\p{L}\d]/u.test(withoutPara(line).replace(SEX_OR_FINAL, " "));
