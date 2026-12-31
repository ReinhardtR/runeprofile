import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Select } from "effect/ui/kit";

const Message = UiSchema.TaggedEnum({
  RequestedOpen: { isOpen: Schema.Boolean },
  Picked: { value: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const SelectField = Html.component({
  name: "SelectField",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    items: Schema.Array(
      Schema.Struct({ value: Schema.String, label: Schema.String }),
    ),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ isOpen: false }),
  update: {
    RequestedOpen: (_, { isOpen }) => ({ isOpen }),
    Picked: ($, message) => $.set({ isOpen: false }).emit(message),
  },
  view: (h, { isOpen }) =>
    Select(h, {
      props: { open: isOpen, value: h.props.value, items: h.props.items },
      onEmit: {
        RequestedOpen: () => Message.RequestedOpen({ isOpen: true }),
        RequestedClose: () => Message.RequestedOpen({ isOpen: false }),
        Picked: ({ value }) =>
          typeof value === "string" ? Message.Picked({ value }) : undefined,
        Settled: () => undefined,
      },
      view: (select) =>
        h.div
          .class("field")
          .children(
            select.label(h.div).children(h.props.label),
            select
              .trigger(h.button.class("input flex justify-between"))
              .children(
                select.value(h.span),
                select.icon(h.span.class("hint")).children("▾"),
              ),
            select
              .positioner(h.div)
              .children(
                select
                  .popup(h.div.class("options"))
                  .children(
                    h.props.items.map(({ label, value }) =>
                      select
                        .item({ element: h.div.class("option"), value })
                        .children(select.itemText(h.div).children(label)),
                    ),
                  ),
              ),
          ),
    }),
});
