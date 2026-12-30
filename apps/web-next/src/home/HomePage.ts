import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Footer } from "../layout/Footer.ts";

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div(Footer(h)),
});
