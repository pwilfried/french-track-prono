// A youth event (U18, U20, juniors…) is never the ordinary discipline of a program (#2982): the
// « 4x100m Relay U18 » read as the ordinary relay would enter the senior teams.

import { titleKey } from "./para-event";

const YOUTH =
  /\b(?:u[ -]?(?:1\d|2[0-3])[mwfhx]?|under[ -]?(?:1\d|2[0-3])|moins de (?:1\d|2[0-3])(?: ans)?|juniors?|cadet(?:te)?s?|espoirs?|minimes?|benjamin(?:e)?s?|youths?|boys|girls|jeunes)\b/g;

/** Whether an event title names an age category. */
export const isYouthEvent = (title: string): boolean => titleKey(title).search(YOUTH) >= 0;

/** The words of a title left once its age categories are taken out. */
export const withoutYouth = (title: string): string => titleKey(title).replace(YOUTH, " ");
