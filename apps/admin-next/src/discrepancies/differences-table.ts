import type { Html } from "effect/ui/html";

import { Checkbox, Table, checkboxCellClass } from "@runeprofile/ui/table";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { ItemIcon } from "../components/item-icon.ts";
import { itemName } from "../items/item-name.ts";
import type { DiscrepancyDetails } from "./discrepancies-api.ts";

export const DifferencesTable = <M>(
  h: Html.H<M>,
  options: {
    readonly items: DiscrepancyDetails["items"];
    readonly selected: ReadonlyArray<number>;
    readonly onSelect: (id: number, withShift: boolean) => M;
    readonly onSelectAll: () => M;
  },
) => {
  const { items, selected } = options;
  return Table(h, {
    children: [
      h.thead(
        h.tr(
          h.th.class(checkboxCellClass).children(
            Checkbox(h, {
              label: "Select all wrong items",
              isChecked: selected.length === items.length,
              onClick: () => options.onSelectAll(),
            }),
          ),
          h.th.class("min-w-40").children("Item"),
          h.th("Here"),
          h.th("In the game"),
          h.th("What to do"),
          h.th("Last announced"),
        ),
      ),
      h.tbody(
        items.map(({ announcedAt, itemId, realQuantity, storedQuantity }) => {
          const name = itemName(itemId);
          return h.tr
            .key(`${itemId}`)
            .attr("data-row", "")
            .children(
              h.td.class(checkboxCellClass).children(
                Checkbox(h, {
                  label: `Select the wrong ${name} (${itemId})`,
                  isChecked: selected.includes(itemId),
                  onClick: (withShift) => options.onSelect(itemId, withShift),
                }),
              ),
              h.td(
                h.div
                  .class("flex items-center gap-2")
                  .attr("title", `Item ${itemId}`)
                  .children(ItemIcon(h, itemId), name),
              ),
              h.td.class("tabular-nums").children(`${storedQuantity}`),
              h.td.class("tabular-nums").children(`${realQuantity}`),
              h.td(
                realQuantity === 0
                  ? h.span.class("text-danger").children("Delete")
                  : `Change to ${realQuantity}`,
              ),
              h.td
                .class("text-muted-foreground")
                .children(
                  announcedAt === null ? "Never" : TimeAgo(h, announcedAt),
                ),
            );
        }),
      ),
    ],
  });
};
