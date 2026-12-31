import type { Html } from "effect/ui/html";

import type { AccountId } from "@runeprofile/domain/account";

import { ItemIcon } from "../components/item-icon.ts";
import { itemName } from "./item-name.ts";
import type { Item } from "./items-api.ts";
import { QuantityCell } from "./quantity-cell.ts";

export const ItemsTable = <M>(
  h: Html.H<M>,
  options: {
    readonly accountId: AccountId;
    readonly items: ReadonlyArray<Item>;
    readonly selected: ReadonlyArray<number>;
    readonly isLoading: boolean;
    readonly onSelect: (id: number, withShift: boolean) => M;
    readonly onSelectAll: () => M;
  },
) => {
  const { accountId, items, selected } = options;
  return h.table
    .class("table")
    .attr("aria-busy", `${options.isLoading}`)
    .children(
      h.thead(
        h.tr(
          h.th(
            h.input
              .attrs({ type: "checkbox", "aria-label": "Select all" })
              .checked(selected.length === items.length)
              .on("click", () => options.onSelectAll()),
          ),
          h.th("Item"),
          h.th("Quantity"),
          h.th("Date (UTC)"),
          h.th("ID"),
        ),
      ),
      h.tbody(
        items.map((item) => {
          const name = itemName(item.id);
          return h.tr.key(`${item.id}`).children(
            h.td(
              h.input
                .attrs({ type: "checkbox", "aria-label": `Select ${name}` })
                .checked(selected.includes(item.id))
                .on("click", ({ shift }) => options.onSelect(item.id, shift)),
            ),
            h.td(h.div.class("row").children(ItemIcon(h, item.id), name)),
            h.td(
              QuantityCell(h, {
                key: `${item.id}`,
                props: { accountId, item },
              }),
            ),
            h.td(item.loggedAt.slice(0, 19)),
            h.td.class("mono").children(`${item.id}`),
          );
        }),
      ),
    );
};
