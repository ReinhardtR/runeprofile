import collapseIcon from "#assets/misc/ca-collapse.png";
import expandIcon from "#assets/misc/ca-expand.png";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { VirtualList } from "effect/ui/kit";

import { Profile } from "@runeprofile/contract/site/profiles";
import {
  type CombatAchievementTask,
  getCombatAchievementTaskPoints,
} from "@runeprofile/runescape";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { plural } from "@runeprofile/ui/numbers";
import { caTierIcon } from "@runeprofile/ui/sprites";

import { ScrollArea } from "../../components/scroll-area.ts";
import { CaFilters, filterTasks } from "./filters.ts";
import { caProgress } from "./progress.ts";

const ROW_HEIGHT = 53;
const ROWS_OUT_OF_VIEW = 12;

const Message = UiSchema.TaggedEnum({ ToggledTask: { index: Schema.Finite } });

const TaskDetail = <M>(h: Html.H<M>, label: string, value: string) =>
  h.span
    .class("text-[16px] leading-tight")
    .children(`${label}: `, h.span.class("text-osrs-white").children(value));

const TaskRow = <M>(
  h: Html.H<M>,
  options: {
    readonly task: CombatAchievementTask;
    readonly isStriped: boolean;
    readonly isCompleted: boolean;
    readonly isExpanded: boolean;
    readonly onToggle: M;
  },
) => {
  const { task, isStriped, isCompleted, isExpanded, onToggle } = options;
  const points = getCombatAchievementTaskPoints(task);
  return h.button
    .attrs({ type: "button", "aria-expanded": `${isExpanded}` })
    .on("click", onToggle)
    .class(
      "group flex min-h-[53px] w-full cursor-pointer gap-x-2 border-b border-osrs-groove px-2 py-1 text-left outline-none hover:bg-white/10 focus-visible:bg-white/10",
      isExpanded ? "bg-white/[0.08]" : isStriped && "bg-white/[0.03]",
    )
    .children(
      h.span
        .class("flex h-[42px] shrink-0 items-center gap-x-2")
        .children(
          h.img
            .attrs({ src: isExpanded ? collapseIcon : expandIcon, alt: "" })
            .class(
              "size-[18px] object-contain [image-rendering:pixelated] group-hover:brightness-125",
            ),
          GameIcon(h, { src: caTierIcon(`${task.tierId}`), alt: "", size: 32 }),
        ),
      h.span
        .class("flex min-w-0 flex-col justify-center")
        .children(
          h.span
            .class(
              "text-[19px] leading-tight",
              isCompleted ? "text-osrs-green" : "text-osrs-light-gray",
            )
            .children(task.name),
          TaskDetail(h, "Monster", task.monster),
          isExpanded &&
            h.span
              .class("mt-1 flex flex-col gap-y-1")
              .children(
                TaskDetail(
                  h,
                  "Type",
                  `${task.type} (+${plural(points, "point")})`,
                ),
                TaskDetail(h, "Description", task.description),
              ),
        ),
    );
};

/** The tasks that pass the filters. Picking one opens its description. */
export const TaskList = Html.component({
  name: "TaskList",
  props: Schema.Struct({ profile: Profile, filters: CaFilters }),
  model: Schema.Struct({ expandedIndex: Schema.NullOr(Schema.Finite) }),
  message: Message,
}).make({
  init: () => ({ expandedIndex: null }),
  update: {
    ToggledTask: ($, { index }) => ({
      expandedIndex: $.model.expandedIndex === index ? null : index,
    }),
  },
  view: (h, { expandedIndex }) => {
    const progress = caProgress(h.props.profile);
    const tasks = filterTasks(progress, h.props.filters);
    return ScrollArea(h, {
      class: "min-h-0",
      children: [
        tasks.length === 0
          ? h.p
              .class("py-8 text-center text-game text-osrs-gray")
              .children("No tasks found")
          : VirtualList(h, {
              props: {
                keys: tasks.map((task) => `${task.index}`),
                itemSize: ROW_HEIGHT,
                overscan: ROWS_OUT_OF_VIEW,
                initialCount: ROWS_OUT_OF_VIEW,
                scrollContainer: { selector: "[data-scroll=content]" },
              },
              view: (list) =>
                list
                  .list(h.div)
                  .class("w-full")
                  .children(
                    list.items.map((position) => {
                      const task = tasks[position];
                      return (
                        task &&
                        list
                          .item({
                            element: h.div.key(`${task.index}`),
                            index: position,
                          })
                          .children(
                            TaskRow(h, {
                              task,
                              isStriped: position % 2 === 0,
                              isCompleted: progress.completed.has(task.index),
                              isExpanded: expandedIndex === task.index,
                              onToggle: Message.ToggledTask({
                                index: task.index,
                              }),
                            }),
                          )
                      );
                    }),
                  ),
            }),
      ],
    });
  },
});
