import type { Html } from "effect/ui/html";

import { ItemIcon } from "../components/item-icon.ts";
import type { SavedActivity } from "./activities-api.ts";
import { describeActivity, typeLabel } from "./describe-activity.ts";

export const ActivitiesTable = <M>(
  h: Html.H<M>,
  options: {
    readonly activities: ReadonlyArray<SavedActivity>;
    readonly selected: ReadonlyArray<string>;
    /** The ones to look at. */
    readonly marked?: ReadonlyArray<string>;
    readonly isLoading?: boolean;
    readonly onSelect: (id: string, withShift: boolean) => M;
    readonly onSelectAll: () => M;
    readonly onEdit?: (activity: SavedActivity) => M | undefined;
  },
) => {
  const { activities, marked, onEdit, selected } = options;
  return h.table
    .class("table")
    .attr("aria-busy", `${options.isLoading === true}`)
    .children(
      h.thead(
        h.tr(
          h.th(
            h.input
              .attrs({ type: "checkbox", "aria-label": "Select all" })
              .checked(selected.length === activities.length)
              .on("click", () => options.onSelectAll()),
          ),
          h.th("Type"),
          h.th("Activity"),
          h.th("Date (UTC)"),
          h.th("ID"),
          h.th(),
        ),
      ),
      h.tbody(
        activities.map((activity) => {
          const { createdAt, id, type } = activity;
          const { detail, itemId, title } = describeActivity(activity);
          const isMarked = marked?.includes(id) === true;
          return h.tr
            .key(id)
            .class(isMarked && "marked")
            .children(
              h.td(
                h.input
                  .attrs({ type: "checkbox", "aria-label": `Select ${title}` })
                  .checked(selected.includes(id))
                  .on("click", ({ shift }) => options.onSelect(id, shift)),
              ),
              h.td(
                h.span.class("badge").children(typeLabel(type)),
                isMarked && h.span.class("badge").children("Duplicate"),
              ),
              h.td(
                h.div
                  .class("row")
                  .children(
                    itemId !== undefined && ItemIcon(h, itemId),
                    h.span(title),
                    h.span.class("hint").children(detail),
                  ),
              ),
              h.td.class("whitespace-nowrap").children(createdAt.slice(0, 19)),
              h.td.class("mono").children(id),
              h.td(
                onEdit !== undefined &&
                  h.button
                    .class("link")
                    .on("click", () => onEdit(activity))
                    .children("Edit"),
              ),
            );
        }),
      ),
    );
};
