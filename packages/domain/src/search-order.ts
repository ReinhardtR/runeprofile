import { Array, Order } from "effect";

const first = Order.flip(Order.Boolean);

/**
 * Whatever someone searches for comes in this order: the name that they typed,
 * who supports us, and then the others. Apart from that they stay as they are.
 */
export const inSearchOrder = <A>(
  found: ReadonlyArray<A>,
  typed: string,
  about: (item: A) => { readonly name: string; readonly isSupporter: boolean },
) => {
  const name = typed.trim().toLowerCase();
  return Array.sortBy<ReadonlyArray<A>>(
    Order.mapInput(first, (item: A) => about(item).name.toLowerCase() === name),
    Order.mapInput(first, (item: A) => about(item).isSupporter),
  )(found);
};
