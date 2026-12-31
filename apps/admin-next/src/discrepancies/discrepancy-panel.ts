import { Array, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { toMinute } from "../api/timestamp.ts";
import { Facts } from "../components/facts.ts";
import { ProfileLink } from "../components/profile-link.ts";
import { select, selectAll } from "../components/selection.ts";
import { ItemId } from "../items/items-api.ts";
import {
  DismissButton,
  ReconcileButton,
  RemoveItemsButton,
} from "./actions.ts";
import { DifferencesTable } from "./differences-table.ts";
import { DiscrepancyDetails } from "./discrepancies-api.ts";

const Message = UiSchema.TaggedEnum({
  ToggledItem: { id: ItemId, withShift: Schema.Boolean },
  ToggledAll: {},
  Removed: {},
  Reconciled: {},
  Dismissed: {},
});

const Events = UiSchema.TaggedEnum({ Reconciled: {}, Dismissed: {} });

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
      case "Reconciled":
      case "Dismissed":
        return $.emit(message);
    }
  },
  view: (h, { selected }) => {
    const { discrepancy } = h.props;
    const { accountId, detectedAt, falseActivities, items, username } =
      discrepancy;
    const toRemove = items.filter((item) => item.realQuantity === 0).length;
    const toChange = items.length - toRemove;
    const seen = { accountId, detectedAt, username };
    return h.div.class("stack").children(
      Facts(h, [
        ["Seen (UTC)", toMinute(detectedAt)],
        ["Different items", `${items.length}`],
        ["To delete", `${toRemove}`],
        ["To change", `${toChange}`],
        ["False activities", `${falseActivities}`],
        ["Items in the game", `${discrepancy.inputItemCount}`],
        ["Items here", `${discrepancy.storedItemCount}`],
        ["Account", discrepancy.hasAccount ? "Exists" : "Deleted"],
      ]),
      h.div.class("row").children(
        ReconcileButton(h, {
          key: "reconcile",
          props: { ...seen, falseActivities, toChange, toRemove },
          onEmit: { Done: () => Message.Reconciled() },
        }),
        DismissButton(h, {
          key: "dismiss",
          props: seen,
          onEmit: { Done: () => Message.Dismissed() },
        }),
        Array.isReadonlyArrayNonEmpty(selected) &&
          RemoveItemsButton(h, {
            key: "remove",
            props: { ...seen, itemIds: selected },
            onEmit: { Done: () => Message.Removed() },
          }),
        ProfileLink(h, username).key("profile"),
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
