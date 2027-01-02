import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Menu } from "effect/ui/kit";

import { buttonClass } from "./button.ts";
import { ChevronDownIcon, MoreIcon } from "./icons.ts";
import { optionClass, optionsClass } from "./options.ts";

const Message = UiSchema.TaggedEnum({
  RequestedOpen: { isOpen: Schema.Boolean },
  Picked: { value: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

/** What can be done, behind one button. */
export const MenuButton = Html.component({
  name: "MenuButton",
  props: Schema.Struct({
    label: Schema.String,
    /** Three dots, for next to other buttons or in a row. */
    isSmall: Schema.optional(Schema.Boolean),
    /** Red, for what can't be undone. */
    isDangerous: Schema.optional(Schema.Boolean),
    items: Schema.Array(
      Schema.Struct({
        value: Schema.String,
        label: Schema.String,
        isDangerous: Schema.optional(Schema.Boolean),
      }),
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
    const { isDangerous, isSmall, items, label } = h.props;
    return Menu(h, {
      props: {
        open: isOpen,
        items,
        align: isSmall === true ? "end" : "start",
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: () => Message.RequestedOpen({ isOpen: true }),
        RequestedClose: () => Message.RequestedOpen({ isOpen: false }),
        Picked: ({ value }) => Message.Picked({ value }),
        Highlighted: () => undefined,
        RequestedQuery: () => undefined,
        Settled: () => undefined,
      },
      view: (menu) =>
        h.div(
          isSmall === true
            ? menu
                .trigger({
                  element: h.button
                    .class(buttonClass({ variant: "ghost", size: "smallIcon" }))
                    .attr("aria-label", label),
                })
                .children(MoreIcon(h).class("size-4"))
            : menu
                .trigger({
                  element: h.button.class(
                    buttonClass({
                      variant: isDangerous === true ? "danger" : "ghost",
                    }),
                  ),
                })
                .children(label, ChevronDownIcon(h).class("size-4")),
          menu.positioner(h.div).children(
            menu.popup(h.div.class(optionsClass)).children(
              items.map(({ isDangerous, label, value }) =>
                menu
                  .item({
                    element: h.div.class(
                      optionClass,
                      isDangerous === true && "text-danger",
                    ),
                    value,
                  })
                  .children(label),
              ),
            ),
          ),
        ),
    });
  },
});
