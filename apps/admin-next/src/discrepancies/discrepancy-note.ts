import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";

import { Loaded } from "../components/loaded.ts";
import { DiscrepancyPanel } from "./discrepancy-panel.ts";
import { FindDiscrepancy } from "./queries.ts";

/** Above someone's items, when they aren't the ones in the game. */
export const DiscrepancyNote = Html.component({
  name: "DiscrepancyNote",
  props: Schema.Struct({ accountId: AccountId }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    discrepancy: {
      query: FindDiscrepancy,
      args: ({ props }) => ({ payload: props }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      !AsyncResult.isInitial(h.queries.discrepancy) &&
        Loaded(
          h,
          h.queries.discrepancy,
          (discrepancy) =>
            discrepancy !== null &&
            h.details
              .class("note")
              .children(
                h.summary(
                  `${discrepancy.items.length} items differ from what the game reports`,
                ),
                DiscrepancyPanel(h, { props: { discrepancy } }),
              ),
        ),
    ),
});
