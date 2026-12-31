import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { GameIcon } from "@runeprofile/ui/game-icon";
import { checkboxClass, tableClass } from "@runeprofile/ui/table";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { toSecond } from "../api/timestamp.ts";
import { ItemIcon } from "../components/item-icon.ts";
import type { SavedActivity } from "./activities-api.ts";
import { describeActivity, typeLabel } from "./describe-activity.ts";

/** With when it was, as someone can do the same thing twice. */
export const nameOf = (activity: SavedActivity): string =>
  `${describeActivity(activity).title}, ${toSecond(activity.createdAt)}`;

export const ActivitiesTable = <M, R = never>(
  h: Html.H<M>,
  options: {
    readonly activities: ReadonlyArray<SavedActivity>;
    readonly selected: ReadonlyArray<string>;
    /** The ones to look at. */
    readonly marked?: ReadonlyArray<string>;
    readonly isLoading?: boolean;
    /** With the exact time, to compare them. */
    readonly isExact?: boolean;
    readonly onSelect: (id: string, withShift: boolean) => M;
    readonly onSelectAll: () => M;
    readonly actions?: (activity: SavedActivity) => View.Input<M, R>;
  },
) => {
  const { actions, activities, isExact, marked, selected } = options;
  return h.table
    .class(tableClass)
    .attr("aria-busy", `${options.isLoading === true}`)
    .children(
      h.thead(
        h.tr(
          h.th.class("w-8").children(
            h.input
              .class(checkboxClass)
              .attrs({ type: "checkbox", "aria-label": "Select all" })
              .checked(selected.length === activities.length)
              .on("click", () => options.onSelectAll()),
          ),
          h.th("What"),
          h.th.class("w-40").children("Kind"),
          h.th.class("w-44").children(isExact === true ? "When (UTC)" : "When"),
          actions !== undefined && h.th.key("actions").class("w-32"),
        ),
      ),
      h.tbody(
        activities.map((activity) => {
          const { createdAt, id, type } = activity;
          const { icon, itemId, title } = describeActivity(activity);
          return h.tr
            .key(id)
            .class("group")
            .attr("data-row", "")
            .children(
              h.td(
                h.input
                  .class(checkboxClass)
                  .attrs({
                    type: "checkbox",
                    "aria-label": `Select ${nameOf(activity)}`,
                  })
                  .checked(selected.includes(id))
                  .on("click", ({ shift }) => options.onSelect(id, shift)),
              ),
              h.td(
                h.div
                  .class("flex items-center gap-3")
                  .children(
                    itemId === undefined
                      ? GameIcon(h, { src: icon, alt: "", size: 24 })
                      : ItemIcon(h, itemId),
                    h.span.class("min-w-0 break-words").children(title),
                    marked?.includes(id) === true &&
                      Tag(h, "Too many", "warning").key("marked"),
                  ),
              ),
              h.td.class("text-muted-foreground").children(typeLabel(type)),
              h.td
                .class("whitespace-nowrap text-muted-foreground tabular-nums")
                .children(
                  isExact === true
                    ? toSecond(createdAt)
                    : TimeAgo(h, createdAt),
                ),
              actions !== undefined &&
                h.td.key("actions").children(actions(activity)),
            );
        }),
      ),
    );
};
