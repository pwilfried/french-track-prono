// A para event (wheelchair, T54, F41, « handisport »…) is never the ordinary discipline (#2918):
// « 1500m Wheelchair » read as the 1500 m would enter its athletes in the wrong race.

/** The classes of World Para Athletics: T or F, then 11-13, 20, 31-38, 40-47, 51-57, 61-64, 71-72. */
const CLASS = String.raw`(?:t[ .-]?|f[.-]?)(?:1[1-3]|20|3[1-8]|4[0-7]|5[1-7]|6[1-4]|7[12])[ab]?(?![\d:])(?:[/-][tf]?\d{2})*`;
const PARA = new RegExp(
  String.raw`\b(?:para(?:lymp\w*|[ -]?ath\w*|[ -]?sport\w*)?|wheel[ -]?chairs?|fauteuils?|handi(?:sport|cap(?:ped)?)?|seated|universal|(?:frame|race) ?run(?:ning|ners?)|ambulatory|ambulants?|amputees?|${CLASS})\b`,
  "gi",
);

/** Whether an event title names a para event. */
export const isParaEvent = (title: string): boolean => title.search(PARA) >= 0;

/** Whether these words say nothing but a para category (« T54 », « Wheelchair T53/54 »). */
export const isParaLabel = (words: string): boolean =>
  isParaEvent(words) && words.replace(PARA, "").trim() === "";
