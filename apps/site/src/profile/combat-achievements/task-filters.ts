import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TASK_TYPES,
  COMBAT_ACHIEVEMENT_TIERS,
} from "@runeprofile/runescape";

import { GameSelect } from "../../components/game-select.ts";
import { FilterIcon } from "../../components/icons.ts";
import { PanelTheme } from "../../supporter/cosmetics.ts";
import { CaCompletion, CaTaskType } from "../search.ts";
import {
  CaFilterChanges,
  CaFilters,
  NO_TASK_FILTERS,
  activeTaskFilters,
} from "./filters.ts";

const ALL = { value: "all", label: "All" };

const TIERS = [
  ALL,
  ...COMBAT_ACHIEVEMENT_TIERS.map(({ id, name }) => ({
    value: `${id}`,
    label: name,
  })),
];

const TYPES = [
  ALL,
  ...COMBAT_ACHIEVEMENT_TASK_TYPES.map((type) => ({
    value: type,
    label: type,
  })),
];

const MONSTERS = [
  ALL,
  ...Array.from(new Set(COMBAT_ACHIEVEMENT_TASKS.map((task) => task.monster)))
    .sort()
    .map((monster) => ({ value: monster, label: monster })),
];

const COMPLETIONS = [
  ALL,
  { value: "completed", label: "Complete" },
  { value: "incomplete", label: "Incomplete" },
];

const isType = Schema.is(CaTaskType);
const isCompletion = Schema.is(CaCompletion);

const BUTTON =
  "h-7 cursor-pointer rounded-tag border-2 border-black bg-black/60 text-[17px] leading-none hover:text-osrs-white";

const Message = UiSchema.TaggedEnum({
  ToggledFilters: {},
  Picked: { changes: CaFilterChanges },
});

export const TaskFiltersEvents = UiSchema.TaggedEnum({
  ChangedFilters: { changes: CaFilterChanges },
});

/** What the task list shows. Folded away on a small screen. */
export const TaskFilters = Html.component({
  name: "TaskFilters",
  props: Schema.Struct({
    filters: CaFilters,
    theme: Schema.optional(PanelTheme),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: TaskFiltersEvents,
}).make({
  init: () => ({ isOpen: false }),
  update: {
    ToggledFilters: ($) => $.evolve({ isOpen: !$.model.isOpen }),
    Picked: ($, { changes }) =>
      $.emit(TaskFiltersEvents.ChangedFilters({ changes })),
  },
  view: (h, { isOpen }) => {
    const { filters, theme } = h.props;
    const active = activeTaskFilters(filters);

    const Field = (options: {
      readonly label: string;
      readonly value: string;
      readonly options: ReadonlyArray<{
        readonly value: string;
        readonly label: string;
      }>;
      readonly toChanges: (value: string) => CaFilterChanges;
    }) =>
      h.div
        .key(options.label)
        .class("flex min-w-0 flex-col gap-y-0.5")
        .children(
          h.span
            .class("text-[15px] leading-none")
            .children(`${options.label}:`),
          GameSelect(h, {
            key: options.label,
            props: {
              label: options.label,
              value: options.value,
              options: options.options,
              theme,
            },
            onEmit: ({ value }) =>
              Message.Picked({ changes: options.toChanges(value) }),
          }),
        );

    return h.div.class("contents").children(
      h.button
        .attrs({ type: "button", "aria-expanded": `${isOpen}` })
        .on("click", Message.ToggledFilters())
        .class(
          BUTTON,
          "mx-1.5 my-1 flex shrink-0 items-center justify-center gap-x-1.5 @xl:hidden",
        )
        .children(
          FilterIcon(h).class("size-3.5"),
          active > 0 ? `Filters (${active})` : "Filters",
        ),
      h.div
        .class(
          "shrink-0 grid-cols-2 content-start gap-x-2 gap-y-2 border-osrs-groove p-1.5 pl-2 @xl:grid @xl:w-[140px] @xl:grid-cols-1 @xl:gap-y-4 @xl:border-r-2",
          isOpen ? "grid" : "hidden",
        )
        .children(
          h.h3
            .class("hidden pt-1 text-center font-bold leading-none @xl:block")
            .children("Filters"),
          Field({
            label: "Tier",
            value: filters.tierId === 0 ? "all" : `${filters.tierId}`,
            options: TIERS,
            toChanges: (value) => ({
              tierId: value === "all" ? 0 : Number(value),
            }),
          }),
          Field({
            label: "Type",
            value: filters.type,
            options: TYPES,
            toChanges: (value) => (isType(value) ? { type: value } : {}),
          }),
          Field({
            label: "Monster",
            value: filters.monster,
            options: MONSTERS,
            toChanges: (value) => ({ monster: value }),
          }),
          Field({
            label: "Completed",
            value: filters.completion,
            options: COMPLETIONS,
            toChanges: (value) =>
              isCompletion(value) ? { completion: value } : {},
          }),
          active > 0 &&
            h.button
              .attr("type", "button")
              .on("click", Message.Picked({ changes: NO_TASK_FILTERS }))
              .class(BUTTON, "col-span-full")
              .children("Clear filters"),
        ),
    );
  },
});
