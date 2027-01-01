import { Schema } from "effect";
import { Component, Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { ManageCompetitionRoute } from "../routes.ts";
import { manageLayer } from "./manage-api.ts";
import { OwnCompetition } from "./own-competition.ts";

/** Where they change one. */
export const ManageCompetitionPage = Html.component({
  name: "ManageCompetitionPage",
  props: Schema.Struct({ route: ManageCompetitionRoute }),
  model: Schema.Null,
  message: Schema.Never,
})
  .make({
    init: () => null,
    update: ($) => $.model,
    head: () => [
      Head.title("Run a clan competition | RuneProfile"),
      HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
    ],
    view: (h) => h.div.children(OwnCompetition(h, { props: h.props })),
  })
  .pipe(Component.provide([manageLayer]));
