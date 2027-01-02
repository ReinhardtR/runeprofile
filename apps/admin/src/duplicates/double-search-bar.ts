import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { buttonClass } from "@runeprofile/ui/button";
import { withCommas } from "@runeprofile/ui/numbers";

import { DoubleSearch, DoubleSearchMessage } from "./double-search.ts";
import { RECENT_DAYS } from "./duplicates-api.ts";
import { RemoveAllExtraButton } from "./remove-extra.ts";

const Message = UiSchema.TaggedEnum({
  ClickedSearch: {},
  ClickedStop: {},
  Removed: { accountId: AccountId },
});

/** Looks for who has something twice, and cleans it up. */
export const DoubleSearchBar = Html.component({
  name: "DoubleSearchBar",
  model: Schema.Null,
  message: Message,
  reads: { search: DoubleSearch },
}).make({
  init: () => null,
  update: {
    ClickedSearch: ($) => $.send(DoubleSearch, DoubleSearchMessage.Started()),
    ClickedStop: ($) => $.send(DoubleSearch, DoubleSearchMessage.Stopped()),
    Removed: ($, { accountId }) =>
      $.send(
        DoubleSearch,
        DoubleSearchMessage.SawRepeated({ accountId, repeated: [] }),
      ),
  },
  view: (h) => {
    const { after, found, looked, problem, status, total } = h.reads.search;
    const isIdle = status === "idle";
    const players = withCommas(looked);
    return h.div.class("flex flex-wrap items-center gap-x-4 gap-y-2").children(
      h.button
        .key("search")
        .class(buttonClass())
        .attr("type", "button")
        .disabled(status === "stopping")
        .on("click", isIdle ? Message.ClickedSearch() : Message.ClickedStop())
        .children(!isIdle ? "Stop" : after === null ? "Search" : "Go on"),
      looked > 0 &&
        h.span
          .key("progress")
          .attr("role", "status")
          .class("text-muted-foreground tabular-nums")
          .children(
            isIdle && after === null
              ? `Looked at everyone who synced in the last ${RECENT_DAYS} days`
              : `Looked at ${players}${total > looked ? ` of about ${withCommas(total)}` : ""} players`,
          ),
      RemoveAllExtraButton(h, {
        key: "remove",
        props: { items: isIdle ? found : [] },
        onEmit: {
          Handled: ({ key }) =>
            Message.Removed({ accountId: AccountId.make(key) }),
        },
      }),
      problem !== null &&
        h.p
          .key("problem")
          .class("w-full text-danger")
          .attr("role", "alert")
          .children(`The search stopped. ${problem}`),
    );
  },
});
