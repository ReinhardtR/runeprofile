import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";
import { NotFound } from "./not-found.ts";

/** For an address that no page has. */
export const NotFoundPage = Html.component({
  name: "NotFoundPage",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: () => [Head.title("Page not found | RuneProfile")],
  view: (h) =>
    NotFound(h, {
      search: {
        label: "Find a player",
        action: AppRoute.SearchPlayers.href(),
      },
    }),
});
