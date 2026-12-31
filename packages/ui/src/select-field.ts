import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Select } from "effect/ui/kit";

import { ChevronDownIcon } from "./icons.ts";
import { inputClass, labelClass } from "./input.ts";
import { optionClass, optionsClass } from "./options.ts";

const Message = UiSchema.TaggedEnum({
  RequestedOpen: { isOpen: Schema.Boolean },
  Picked: { value: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const SelectField = Html.component({
  name: "SelectField",
  props: Schema.Struct({
    label: Schema.String,
    /** For who can't see what it is about. */
    isLabelHidden: Schema.optional(Schema.Boolean),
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
  view: (h, { isOpen }) => {
    const { isLabelHidden, items, label, value } = h.props;
    return Select(h, {
      props: { open: isOpen, value, items, sideOffset: 4 },
      onEmit: {
        RequestedOpen: () => Message.RequestedOpen({ isOpen: true }),
        RequestedClose: () => Message.RequestedOpen({ isOpen: false }),
        Picked: ({ value }) =>
          typeof value === "string" ? Message.Picked({ value }) : undefined,
        Settled: () => undefined,
      },
      view: (select) =>
        h.div
          .class("flex flex-col gap-1.5")
          .children(
            select
              .label(
                h.div.class(isLabelHidden === true ? "sr-only" : labelClass),
              )
              .children(label),
            select
              .trigger(
                h.button.class(
                  inputClass,
                  "flex items-center justify-between gap-2",
                ),
              )
              .children(
                select.value(h.span.class("truncate")),
                select
                  .icon(h.span)
                  .children(
                    ChevronDownIcon(h).class("size-4 text-muted-foreground"),
                  ),
              ),
            select
              .positioner(h.div)
              .children(
                select
                  .popup(h.div.class(optionsClass))
                  .children(
                    items.map(({ label, value }) =>
                      select
                        .item({ element: h.div.class(optionClass), value })
                        .children(select.itemText(h.div).children(label)),
                    ),
                  ),
              ),
          ),
    });
  },
});
