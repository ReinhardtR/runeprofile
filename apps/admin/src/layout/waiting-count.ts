import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Tag } from "@runeprofile/ui/tag";

import { entriesOf, waitingQueries } from "../waiting/entries.ts";

/** How much waits on the front page. */
export const WaitingCount = Html.component({
  name: "WaitingCount",
  props: Schema.Struct({ handledItems: Schema.Array(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: waitingQueries,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { length } = entriesOf(h.queries, h.props.handledItems);
    return h.span.children(length > 0 && Tag(h, `${length}`, "mark"));
  },
});
