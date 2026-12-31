import type { Html } from "effect/ui/html";

import type { AccountId } from "@runeprofile/domain/account";
import { checkboxClass, tableClass } from "@runeprofile/ui/table";

import { toSecond } from "../api/timestamp.ts";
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
    .class(tableClass)
    .attr("aria-busy", `${options.isLoading}`)
    .children(
      h.thead(
        h.tr(
          h.th.class("w-8").children(
            h.input
              .class(checkboxClass)
              .attrs({ type: "checkbox", "aria-label": "Select all" })
              .checked(selected.length === items.length)
              .on("click", () => options.onSelectAll()),
          ),
          h.th("Item"),
          h.th.class("w-64").children("Quantity"),
          h.th.class("w-44").children("When (UTC)"),
        ),
      ),
      h.tbody(
        items.map((item) => {
          const name = itemName(item.id);
          return h.tr
            .key(`${item.id}`)
            .attr("data-row", "")
            .children(
              h.td(
                h.input
                  .class(checkboxClass)
                  .attrs({
                    type: "checkbox",
                    "aria-label": `Select ${name} (${item.id})`,
                  })
                  .checked(selected.includes(item.id))
                  .on("click", ({ shift }) => options.onSelect(item.id, shift)),
              ),
              h.td(
                h.div
                  .class("flex items-center gap-3")
                  .children(
                    ItemIcon(h, item.id),
                    name,
                    h.span
                      .class("text-xs text-faint-foreground")
                      .children(`${item.id}`),
                  ),
              ),
              h.td(
                QuantityCell(h, {
                  key: `${item.id}`,
                  props: { accountId, item },
                }),
              ),
              h.td
                .class("whitespace-nowrap text-muted-foreground tabular-nums")
                .children(toSecond(item.loggedAt)),
            );
        }),
      ),
    );
};
