import type { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { linkClass } from "@runeprofile/ui/button";
import { withCommas } from "@runeprofile/ui/numbers";

import { ItemIcon } from "../components/item-icon.ts";
import { itemName } from "./item-name.ts";
import type { Item } from "./items-api.ts";

const MOST = 16;

/** What someone got last, like in the game. */
export const NewestItems = <M>(
  h: Html.H<M>,
  options: { readonly items: ReadonlyArray<Item>; readonly href: string },
) => {
  const { href, items } = options;
  return h.section
    .key("newest")
    .class(boxClass, "flex flex-col gap-3")
    .children(
      h.header.class("flex items-center justify-between gap-4").children(
        h.h2.class("text-title").children("Newest in the log"),
        h.a
          .class(linkClass)
          .attr("href", href)
          .children(`All ${withCommas(items.length)}`),
      ),
      h.ul.class("flex flex-wrap gap-1.5").children(
        items.slice(0, MOST).map(({ id, quantity }) => {
          const name = `${itemName(id)}${quantity > 1 ? ` × ${withCommas(quantity)}` : ""}`;
          return h.li
            .key(`${id}`)
            .class(
              "grid size-10.5 place-items-center rounded-tag border bg-sunken",
            )
            .attr("title", name)
            .children(ItemIcon(h, id), h.span.class("sr-only").children(name));
        }),
      ),
    );
};
