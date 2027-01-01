import { Array, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DECISIONS } from "../components/decisions.ts";
import { select, selectAll, shownOf } from "../components/selection.ts";
import { ItemId } from "../items/items-api.ts";
import {
  DismissButton,
  ReconcileButton,
  RemoveDifferentItemsButton,
} from "./actions.ts";
import { DifferencesTable } from "./differences-table.ts";
import { DiscrepancyDetails } from "./discrepancies-api.ts";
import { keyOf } from "./handle-many.ts";
import { needsALook } from "./needs-a-look.ts";

const Message = UiSchema.TaggedEnum({
  ToggledItem: { id: ItemId, withShift: Schema.Boolean },
  ToggledAll: {},
  Removed: {},
  Handled: {},
});

const Events = UiSchema.TaggedEnum({ Handled: { key: Schema.String } });

const nothing = { selected: [], last: null };

/** Where the items here differ from those in the game, and what to do. */
export const DiscrepancyPanel = Html.component({
  name: "DiscrepancyPanel",
  props: Schema.Struct({ discrepancy: DiscrepancyDetails }),
  model: Schema.Struct({
    selected: Schema.Array(ItemId),
    last: Schema.NullOr(ItemId),
  }),
  message: Message,
  events: Events,
}).make({
  init: () => nothing,
  update: ($, message) => {
    const ids = $.props.discrepancy.items.map(({ itemId }) => itemId);
    switch (message._tag) {
      case "ToggledItem":
        return select(ids, $.model, message.id, message.withShift);
      case "ToggledAll":
        return selectAll(ids, $.model);
      case "Removed":
        return nothing;
      case "Handled":
        return $.emit(Events.Handled({ key: keyOf($.props.discrepancy) }));
    }
  },
  view: (h, model) => {
    const { discrepancy } = h.props;
    const { accountId, detectedAt, falseActivities, items, username } =
      discrepancy;
    const seen = { accountId, detectedAt, username };
    const selected = shownOf(
      model.selected,
      items.map(({ itemId }) => itemId),
    );
    const reason = needsALook(discrepancy);
    return h.div.class("flex flex-col gap-4").children(
      h.p
        .class("text-muted-foreground")
        .children(
          reason === null
            ? "All of it comes from an old bug of ours, so it can be fixed."
            : h.span.class("text-warning").children(reason),
          ` The game counts ${discrepancy.inputItemCount} items, and here there are ${discrepancy.storedItemCount}.`,
          !discrepancy.hasAccount && " The profile was deleted since.",
        ),
      h.div
        .class("flex flex-wrap items-center gap-2")
        .attr(DECISIONS, "")
        .children(
          ReconcileButton(h, {
            key: "reconcile",
            props: {
              ...seen,
              falseActivities,
              itemCount: items.length,
              isKnownBug: reason === null,
            },
            onEmit: { Done: () => Message.Handled() },
          }),
          DismissButton(h, {
            key: "dismiss",
            props: seen,
            onEmit: { Done: () => Message.Handled() },
          }),
          Array.isReadonlyArrayNonEmpty(selected) &&
            RemoveDifferentItemsButton(h, {
              key: "remove",
              props: { ...seen, itemIds: selected },
              onEmit: { Done: () => Message.Removed() },
            }),
        ),
      DifferencesTable(h, {
        items,
        selected,
        onSelect: (id, withShift) => Message.ToggledItem({ id, withShift }),
        onSelectAll: () => Message.ToggledAll(),
      }),
    );
  },
});
