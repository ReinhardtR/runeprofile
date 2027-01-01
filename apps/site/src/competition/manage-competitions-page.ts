import { Schema } from "effect";
import { Component, Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { manageLayer } from "./manage-api.ts";
import { OwnCompetitions } from "./own-competitions.ts";

/** Where the owner of a clan and their staff make competitions. */
export const ManageCompetitionsPage = Html.component({
  name: "ManageCompetitionsPage",
  model: Schema.Null,
  message: Schema.Never,
})
  .make({
    init: () => null,
    update: ($) => $.model,
    head: () => [
      Head.title("Run clan competitions | RuneProfile"),
      HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
    ],
    view: (h) => h.div.children(OwnCompetitions(h, {})),
  })
  .pipe(Component.provide([manageLayer]));
