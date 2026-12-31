import { Array, Order, pipe } from "effect";

import type { Found } from "@runeprofile/contract/site/profiles";

const wrongCapitals = (username: string, query: string) =>
  Array.countBy(
    query.split(""),
    (character, index) => username.charAt(index) !== character,
  );

/**
 * What still fits while the next results are on their way. Names written the way
 * they were typed come first.
 */
export const bestMatches = (players: ReadonlyArray<Found>, query: string) =>
  pipe(
    players,
    Array.filter(({ username }) =>
      username.toLowerCase().startsWith(query.toLowerCase()),
    ),
    Array.sortWith(
      ({ username }) => wrongCapitals(username, query),
      Order.Number,
    ),
  );
