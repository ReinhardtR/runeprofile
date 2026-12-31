import { Array, Order } from "effect";

import type { PlayerRoute } from "../routes.ts";
import { itemName } from "./item-name.ts";
import type { Item } from "./items-api.ts";

export const ITEMS_PER_PAGE = 100;

type Search = PlayerRoute["search"];

const ORDERS = {
  name: Order.mapInput(Order.String, ({ id }: Item) => itemName(id)),
  quantity: Order.mapInput(
    Order.flip(Order.Number),
    ({ quantity }: Item) => quantity,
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
  const sorted =
    sort === undefined ? matching : Array.sort(matching, ORDERS[sort]);
  const from = (page - 1) * ITEMS_PER_PAGE;
  return {
    total: matching.length,
    items: sorted.slice(from, from + ITEMS_PER_PAGE),
  };
};
