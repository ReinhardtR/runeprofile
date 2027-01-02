import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Select } from "effect/ui/kit";

import { overPageClass } from "@runeprofile/ui/layers";

import { PanelTheme } from "../supporter/cosmetics.ts";
import { ScrollArea } from "./scroll-area.ts";

const Option = Schema.Struct({ value: Schema.String, label: Schema.String });

const Message = UiSchema.TaggedEnum({
  RequestedOpen: { isOpen: Schema.Boolean },
  PickedOption: { value: Schema.String },
});

export const GameSelectEvents = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
});

/** A dropdown drawn like the ones in the game. */
export const GameSelect = Html.component({
  name: "GameSelect",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    options: Schema.Array(Option),
    theme: Schema.optional(PanelTheme),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: GameSelectEvents,
  restore: false,
}).make({
  init: () => ({ isOpen: false }),
  update: {
    RequestedOpen: (_, { isOpen }) => ({ isOpen }),
    PickedOption: ($, { value }) =>
      $.set({ isOpen: false }).emit(GameSelectEvents.Picked({ value })),
  },
  view: (h, { isOpen }) => {
    const { label, value, options, theme } = h.props;
    return Select(h, {
      props: {
        open: isOpen,
        value,
        items: options,
        alignItemWithTrigger: false,
        sideOffset: 1,
      },
      onEmit: {
        RequestedOpen: () => Message.RequestedOpen({ isOpen: true }),
        RequestedClose: () => Message.RequestedOpen({ isOpen: false }),
        Picked: ({ value }) =>
          typeof value === "string"
            ? Message.PickedOption({ value })
            : undefined,
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.class("contents").children(
          select
            .trigger(h.button)
            .attrs({ type: "button", "aria-label": label })
            .class(
              "flex h-[26px] w-full cursor-pointer items-stretch border border-osrs-border bg-black/20 font-runescape text-[17px] leading-6 text-osrs-orange outline-none [text-shadow:none] hover:brightness-125 focus-visible:brightness-125",
            )
            .children(
              select.value(h.span).class("flex-1 truncate pl-2 text-center"),
              select.icon(h.span).class("osrs-scroll-down !h-full"),
            ),
          select
            .positioner(h.div)
            .class(overPageClass, "w-(--anchor-width)")
            .children(
              select
                .popup(h.div)
                .attr("data-panel-theme", theme)
                .class(
                  "border border-osrs-border bg-[#1f1f1f] font-runescape text-[17px] leading-tight text-osrs-orange outline-none",
                )
                .children(
                  ScrollArea(h, {
                    class: "max-h-[220px]",
                    children: [
                      select
                        .list(h.div)
                        .attr("aria-label", label)
                        .children(
                          options.map(({ value, label }) =>
                            select
                              .item({ element: h.div.key(value), value })
                              .class(
                                "cursor-pointer px-2 py-[3px] outline-none data-highlighted:bg-white/15 data-selected:text-osrs-white",
                              )
                              .children(select.itemText(h.div).children(label)),
                          ),
                        ),
                    ],
                  }),
                ),
            ),
        ),
    });
  },
});
