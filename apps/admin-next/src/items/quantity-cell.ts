import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { AccountId } from "@runeprofile/domain/account";

import { messageOf } from "../api/api-error.ts";
import { readFields } from "../components/read-fields.ts";
import { failed, succeeded } from "../components/toasts.ts";
import { itemName } from "./item-name.ts";
import { Item, Quantity } from "./items-api.ts";
import { SetItemQuantity } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  ClickedEdit: {},
  UpdatedDraft: { value: Schema.String },
  Submitted: {},
  Cancelled: {},
  Saved: { quantity: Quantity },
  Failed: { reason: Schema.String },
});

const isQuantity = Schema.is(Quantity);

export const QuantityCell = Html.component({
  name: "QuantityCell",
  props: Schema.Struct({ accountId: AccountId, item: Item }),
  model: Schema.Struct({
    draft: Schema.NullOr(Schema.String),
    isBusy: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({ draft: null, isBusy: false }),
  update: {
    ClickedEdit: ($) => $.evolve({ draft: `${$.props.item.quantity}` }),
    UpdatedDraft: ($, { value }) => $.evolve({ draft: value }),
    Submitted: ($) => {
      if ($.model.isBusy) return $.model;
      const { quantity } = readFields(
        { quantity: Quantity },
        { quantity: $.model.draft ?? "" },
      ).values;
      return isQuantity(quantity)
        ? $.evolve({ isBusy: true }).run(
            SetItemQuantity.make({
              payload: {
                accountId: $.props.accountId,
                itemId: $.props.item.id,
                quantity,
              },
            }).pipe(
              Command.match({
                onSuccess: () => Message.Saved({ quantity }),
                onFailure: (failure) =>
                  Message.Failed({ reason: messageOf(failure) }),
              }),
            ),
          )
        : $.send(
            ToastProvider,
            failed("A quantity is a whole number, 0 or up"),
          );
    },
    Cancelled: ($) => $.evolve({ draft: null }),
    Saved: ($, { quantity }) => {
      const name = itemName($.props.item.id);
      return $.set({ draft: null, isBusy: false }).send(
        ToastProvider,
        succeeded(
          quantity === 0 ? `Removed ${name}` : `Saved ${quantity} × ${name}`,
        ),
      );
    },
    Failed: ($, { reason }) =>
      $.evolve({ isBusy: false }).send(
        ToastProvider,
        failed("Could not save the quantity", reason),
      ),
  },
  view: (h, { draft, isBusy }) =>
    draft === null
      ? h.button
          .key("quantity")
          .class("link")
          .attr("title", "Change the quantity")
          .on("click", Message.ClickedEdit())
          .children(`${h.props.item.quantity}`)
      : h.form
          .key("form")
          .class("row")
          .on("submit", Message.Submitted())
          .children(
            h.input
              .class("input w-28")
              .attrs({
                type: "number",
                min: "0",
                "aria-label": "Quantity, 0 removes the item",
                autofocus: "",
              })
              .value(draft)
              .on("input", ({ value }) => Message.UpdatedDraft({ value })),
            h.button
              .class("link")
              .attr("type", "submit")
              .disabled(isBusy)
              .children("Save"),
            h.button
              .class("link")
              .attr("type", "button")
              .on("click", Message.Cancelled())
              .children("Cancel"),
          ),
});
