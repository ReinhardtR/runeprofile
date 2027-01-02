import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { Nothing } from "@runeprofile/ui/nothing";

import { Loaded } from "../components/loaded.ts";
import { DiscrepancyPanel } from "./discrepancy-panel.ts";
import { FindDiscrepancy } from "./queries.ts";

const Message = UiSchema.TaggedEnum({ Handled: { key: Schema.String } });

const Events = UiSchema.TaggedEnum({ Handled: { key: Schema.String } });

/** The items of someone that differ from those in the game. */
export const DiscrepancyDecision = Html.component({
  name: "DiscrepancyDecision",
  props: Schema.Struct({ accountId: AccountId }),
  model: Schema.Null,
  message: Message,
  events: Events,
  queries: {
    details: {
      query: FindDiscrepancy,
      args: ({ props }) => ({ payload: props }),
    },
  },
}).make({
  init: () => null,
  update: { Handled: ($, message) => $.emit(Events.Handled(message)) },
  view: (h) =>
    Loaded(h, h.queries.details, (discrepancy) =>
      discrepancy === null
        ? Nothing(h, "It was handled already").key("nothing")
        : DiscrepancyPanel(h, {
            key: discrepancy.detectedAt,
            props: { discrepancy },
            onEmit: { Handled: (event) => Message.Handled(event) },
          }),
    ),
});
