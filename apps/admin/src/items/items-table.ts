import type { Html } from "effect/ui/html";

import type { AccountId } from "@runeprofile/domain/account";
import { Checkbox, Table, checkboxCellClass } from "@runeprofile/ui/table";
import { TimeAgo } from "@runeprofile/ui/time-ago";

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
  return Table(h, {
    isLoading: options.isLoading,
    children: [
      h.thead(
        h.tr(
          h.th.class(checkboxCellClass).children(
            Checkbox(h, {
              label: "Select all",
              isChecked: selected.length === items.length,
              onClick: () => options.onSelectAll(),
            }),
          ),
          h.th.class("min-w-48").children("Item"),
          h.th.class("w-64").children("Quantity"),
          h.th.class("w-44").children("When"),
        ),
      ),
      h.tbody(
        items.map((item) => {
          const name = itemName(item.id);
          return h.tr
            .key(`${item.id}`)
            .attr("data-row", "")
            .children(
              h.td.class(checkboxCellClass).children(
                Checkbox(h, {
                  label: `Select ${name} (${item.id})`,
                  isChecked: selected.includes(item.id),
                  onClick: (withShift) => options.onSelect(item.id, withShift),
                }),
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
                .children(TimeAgo(h, item.loggedAt)),
            );
        }),
      ),
    ],
  });
};
