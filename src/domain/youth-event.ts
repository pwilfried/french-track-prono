// An event of an age category (U18, juniors, masters…) is never the ordinary discipline of a program (#2982): the
// « 4x100m Relay U18 » read as the ordinary relay would enter the senior teams.

import { titleKey } from "./para-event";

const YOUTH =
  /\b(?:u[ .-]{0,2}(?:1\d|2[0-3])[mwfhx]?|under[ -]?(?:1\d|2[0-3])|moins de (?:1\d|2[0-3])(?: ans)?|juniors?|cadet(?:te)?s?|espoirs?|minimes?|benjamin(?:e)?s?|youths?|boys|girls|jeunes)\b/g;

/** Masters, by word or by class (« M40 », « W35 »). */
const MASTERS = /\b(?:masters?|veteran(?:e)?s?|[mw](?:[3-9][05]|100))\b/g;

/** Whether an event title names a youth category. */
export const isYouthEvent = (title: string): boolean => titleKey(title).search(YOUTH) >= 0;

/** Whether an event title names a masters category (#3341). */
export const isMastersEvent = (title: string): boolean => titleKey(title).search(MASTERS) >= 0;

/** The words of a title left once its youth categories are taken out. */
export const withoutYouth = (title: string): string => titleKey(title).replace(YOUTH, " ");

/** The words of a title left once its masters categories are taken out. */
export const withoutMasters = (title: string): string => titleKey(title).replace(MASTERS, " ");
