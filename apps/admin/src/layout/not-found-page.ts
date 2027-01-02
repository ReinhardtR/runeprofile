import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { SearchIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";

/** For an address that no page has. */
export const NotFoundPage = Html.component({
  name: "NotFoundPage",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: () => [Head.title("Not found")],
  view: (h) => Nothing(h, "This page doesn't exist", { icon: SearchIcon }),
});
