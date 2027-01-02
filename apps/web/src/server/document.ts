import { Schema, String } from "effect";

import { PROFILE_END_ID } from "../profile/profile-end.ts";
import { type AppRoute, ManageClanRoute, SearchRoute } from "../routes.ts";

// The HTML arrives in pieces, and the side-by-side layout jumps if it is
// painted before the last panels are in. Holds the first paint for them.
const WAIT_FOR_PROFILE = `<link rel="expect" href="#${PROFILE_END_ID}" blocking="render" media="(min-width: 1280px)">`;

const PAGE_PRELOADS = /<link [^>]*data-page="([\w-]+)"[^>]*>\s*/g;

const isSearching = Schema.is(SearchRoute);
const isManaging = Schema.is(ManageClanRoute);

/** Most pages are called after their route. */
const pageOf = (route: AppRoute | undefined) => {
  if (isSearching(route)) return "search";
  if (isManaging(route)) return "customize-clan";
  return String.snakeToKebab(String.pascalToSnake(route?._tag ?? ""));
};

/** Adds what the first load of a page needs, which navigating to it doesn't. */
export const completeDocument = (html: string, route: AppRoute | undefined) => {
  const page = pageOf(route);
  const preloaded = html.replace(PAGE_PRELOADS, (link, name: string) =>
    name === `${page}-page` ? link : "",
  );
  return html.includes(`id="${PROFILE_END_ID}"`)
    ? preloaded.replace("</head>", `${WAIT_FOR_PROFILE}</head>`)
    : preloaded;
};
