import { Schema } from "effect";
import { Component, Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { manageLayers } from "./manage-competition-page.ts";
import { NewCompetition } from "./new-competition.ts";

/** Where the owner of a clan and their staff make a competition. */
export const NewCompetitionPage = Html.component({
  name: "NewCompetitionPage",
  model: Schema.Null,
  message: Schema.Never,
})
  .make({
    init: () => null,
    update: ($) => $.model,
    head: () => [
      Head.title("New clan competition | RuneProfile"),
      HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
    ],
    view: (h) => h.div.children(NewCompetition(h, {})),
  })
  .pipe(Component.provide(manageLayers));
