import { Array, Order } from "effect";

import type { ItemOrder, PlayerRoute } from "../routes.ts";
import { itemName } from "./item-name.ts";
import type { Item } from "./items-api.ts";

export const ITEMS_PER_PAGE = 100;

type Search = PlayerRoute["search"];

/** Of items that are newest first. */
const ORDERS: Record<
  ItemOrder,
  (items: ReadonlyArray<Item>) => ReadonlyArray<Item>
> = {
  oldest: Array.reverse,
  name: Array.sortWith(({ id }) => itemName(id), Order.String),
  id: Array.sortWith(({ id }) => id, Order.Number),
  quantity: Array.sortWith(
    ({ quantity }) => quantity,
    Order.flip(Order.Number),
  ),
};

/** Those that match, and of those the page that is open. Newest first. */
export const shownItems = (
  items: ReadonlyArray<Item>,
  { item = "", page = 1, sort }: Pick<Search, "item" | "page" | "sort">,
) => {
  const term = item.trim().toLowerCase();
  const matching = items.filter(
    ({ id }) => itemName(id).toLowerCase().includes(term) || `${id}` === term,
  );
  const sorted = sort === undefined ? matching : ORDERS[sort](matching);
  const from = (page - 1) * ITEMS_PER_PAGE;
  return {
    total: matching.length,
    items: sorted.slice(from, from + ITEMS_PER_PAGE),
  };
};
