import type { Html } from "effect/ui/html";

import { toMinute } from "../api/timestamp.ts";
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
  return h.table.class("table").children(
    h.thead(
      h.tr(
        h.th(
          h.input
            .attrs({ type: "checkbox", "aria-label": "Select all" })
            .checked(selected.length === items.length)
            .on("click", () => options.onSelectAll()),
        ),
        h.th("Item"),
        h.th("In the game"),
        h.th("Here"),
        h.th("Difference"),
        h.th(),
        h.th("Announced (UTC)"),
        h.th("ID"),
      ),
    ),
    h.tbody(
      items.map(({ announcedAt, itemId, realQuantity, storedQuantity }) => {
        const name = itemName(itemId);
        const difference = realQuantity - storedQuantity;
        return h.tr.key(`${itemId}`).children(
          h.td(
            h.input
              .attrs({ type: "checkbox", "aria-label": `Select ${name}` })
              .checked(selected.includes(itemId))
              .on("click", ({ shift }) => options.onSelect(itemId, shift)),
          ),
          h.td(h.div.class("row").children(ItemIcon(h, itemId), name)),
          h.td(`${realQuantity}`),
          h.td(`${storedQuantity}`),
          h.td(`${difference > 0 ? "+" : ""}${difference}`),
          h.td(
            h.span
              .class("badge")
              .children(realQuantity === 0 ? "Delete" : "Change"),
          ),
          h.td(announcedAt === null ? "" : toMinute(announcedAt)),
          h.td.class("mono").children(`${itemId}`),
        );
      }),
    ),
  );
};
