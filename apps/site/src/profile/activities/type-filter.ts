import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Menu } from "effect/ui/kit";

import { ActivityType } from "@runeprofile/domain/activity";

import { CheckIcon, FilterIcon } from "../../components/icons.ts";

const TYPES: ReadonlyArray<{
  readonly value: ActivityType;
  readonly label: string;
}> = [
  { value: "new_item_obtained", label: "New Item Obtained" },
  { value: "level_up", label: "Level Up" },
  { value: "xp_milestone", label: "XP Milestone" },
  { value: "kc_milestone", label: "KC Milestone" },
  { value: "achievement_diary_tier_completed", label: "Achievement Diary" },
  { value: "combat_achievement_tier_reached", label: "Combat Achievement" },
  {
    value: "combat_achievement_task_completed",
    label: "Combat Achievement Task",
  },
  { value: "quest_completed", label: "Quest Completed" },
  { value: "maxed", label: "Maxed" },
  { value: "pet_obtained", label: "Pet" },
  { value: "valuable_drop", label: "Valuable Drop" },
];
const isActivityType = Schema.is(ActivityType);

const CLEAR = { value: "clear", label: "Clear all" };

const ITEM =
  "relative flex cursor-default select-none items-center gap-1.5 rounded-md py-1 pl-1.5 pr-8 text-sm outline-hidden data-highlighted:bg-accent data-highlighted:text-accent-foreground";

export const TypeFilterMessage = UiSchema.TaggedEnum({
  RequestedOpen: { isOpen: Schema.Boolean },
  Picked: { type: ActivityType },
  Cleared: {},
});

export const TypeFilterEvents = UiSchema.TaggedEnum({
  PickedTypes: { types: Schema.Array(ActivityType) },
});

/** Picks which kinds of activity to show. None picked shows all of them. */
export const TypeFilter = Html.component({
  name: "TypeFilter",
  props: Schema.Struct({ selected: Schema.Array(ActivityType) }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: TypeFilterMessage,
  events: TypeFilterEvents,
  restore: false,
}).make({
  init: () => ({ isOpen: false }),
  update: {
    RequestedOpen: (_, { isOpen }) => ({ isOpen }),
    Picked: ($, { type }) => {
      const { selected } = $.props;
      const others = selected.filter((other) => other !== type);
      const added = others.length === selected.length ? [type] : [];
      return $.emit(
        TypeFilterEvents.PickedTypes({ types: [...others, ...added] }),
      );
    },
    Cleared: ($) => $.emit(TypeFilterEvents.PickedTypes({ types: [] })),
  },
  view: (h, { isOpen }) => {
    const { selected } = h.props;
    const count = selected.length;
    const Separator = h.div.class("-mx-1 my-1 h-px bg-border");
    return Menu(h, {
      props: {
        open: isOpen,
        align: "end",
        sideOffset: 4,
        items: [
          ...TYPES.map((type) => ({
            ...type,
            checked: selected.includes(type.value),
          })),
          ...(count > 0 ? [{ ...CLEAR, checked: false }] : []),
        ],
      },
      onEmit: {
        RequestedOpen: () => TypeFilterMessage.RequestedOpen({ isOpen: true }),
        RequestedClose: () =>
          TypeFilterMessage.RequestedOpen({ isOpen: false }),
        Picked: ({ value }) =>
          isActivityType(value)
            ? TypeFilterMessage.Picked({ type: value })
            : TypeFilterMessage.Cleared(),
        Highlighted: () => undefined,
        RequestedQuery: () => undefined,
        Settled: () => undefined,
      },
      view: (menu) =>
        h.div.children(
          menu
            .trigger({ element: h.button })
            .attr("type", "button")
            .class(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            )
            .children(
              FilterIcon(h).class("size-3.5"),
              count > 0 ? `${count} filter${count > 1 ? "s" : ""}` : "Filter",
            ),
          menu
            .positioner(h.div)
            .class("popup-layer")
            .children(
              menu
                .popup(h.div)
                .class(
                  "popup max-h-(--available-height) w-56 overflow-y-auto overflow-x-hidden rounded-lg bg-popover p-1 text-popover-foreground shadow-md outline-none ring-1 ring-foreground/10",
                )
                .children(
                  h.p
                    .class(
                      "px-1.5 py-1 text-xs font-medium text-muted-foreground",
                    )
                    .children("Activity Types"),
                  Separator,
                  TYPES.map(({ value, label }) =>
                    menu
                      .checkboxItem({ element: h.div.key(value), value })
                      .class(ITEM)
                      .children(
                        menu
                          .checkboxItemIndicator({ element: h.span, value })
                          ?.class("absolute right-2")
                          .children(CheckIcon(h).class("size-4")),
                        label,
                      ),
                  ),
                  count > 0 && [
                    Separator,
                    menu
                      .checkboxItem({ element: h.div, value: CLEAR.value })
                      .class(ITEM)
                      .children(CLEAR.label),
                  ],
                ),
            ),
        ),
    });
  },
});
