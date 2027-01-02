import { Effect } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import {
  COLLECTION_LOG_ITEMS,
  type CollectionLogPage,
  type KillCounts,
} from "@runeprofile/runescape";
import { formatRelativeTime } from "@runeprofile/ui/dates";
import { Tips } from "@runeprofile/ui/tips";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { lazyPart } from "../browser/lazy-part.ts";
import { type Detail, DetailList } from "../components/detail-list.ts";
import { newTab, wikiUrl } from "../components/external-links.ts";
import { ItemIcon } from "../components/item-icon.ts";
import { ScrollArea } from "../components/scroll-area.ts";
import { WikiLink } from "../components/wiki-link.ts";
import type { OwnedItem, OwnedItems } from "./owned-items.ts";

/** A lot of numbers, and nobody on a phone sees them. */
const DropRates = lazyPart("DropRates", () =>
  import("./drop-rates.ts").then((module) => module.DropRates),
);

const LoadDropRates = Mount.make(
  "LoadDropRates",
  {},
  Effect.fnUntraced(function* (grid: HTMLElement) {
    const signal = yield* Effect.abortSignal;
    for (const type of ["pointerover", "focusin"]) {
      grid.addEventListener(type, DropRates.preload, { once: true, signal });
    }
    return yield* Effect.never;
  }),
);

const itemName = (id: number) => COLLECTION_LOG_ITEMS[id] ?? "Unknown";

/** With what the picture and the number on it say. */
const itemLabel = (id: number, quantity: number) => {
  if (quantity === 0) return `${itemName(id)}, missing`;
  return quantity > 1 ? `${itemName(id)}, ${quantity}` : itemName(id);
};

type Atlas = ItemAtlasResult;

const LogIcon = <M>(h: Html.H<M>, atlas: Atlas, id: number, isOwned: boolean) =>
  ItemIcon(h, {
    atlas,
    id,
    name: itemName(id),
    size: 54,
    class: isOwned ? undefined : "opacity-30",
  });

const ItemDetails = <M>(
  h: Html.H<M>,
  options: {
    readonly id: number;
    readonly owned: OwnedItem | undefined;
    readonly killCounts: KillCounts | undefined;
    readonly shares: ReadonlyArray<Detail> | undefined;
  },
) => {
  const { id, owned, killCounts, shares } = options;
  const quantity = owned?.quantity ?? 0;
  return h.div(
    shares
      ? DetailList(h, [
          { label: itemName(id), value: `${quantity}` },
          ...shares,
        ])
      : h.p.class("text-sm font-semibold").children(itemName(id)),
    owned?.obtainedAt &&
      h.p
        .class("mt-1 text-xs text-muted-foreground")
        .children(`Obtained ${formatRelativeTime(owned.obtainedAt)}`),
    DropRates(h, {
      props: { itemId: id, quantity, killCounts },
      fallback: (result) =>
        AsyncResult.isFailure(result)
          ? h.p
              .class("mt-2 text-xs text-muted-foreground")
              .children("Couldn't load the drop rates.")
          : h.div,
    }),
  );
};

/** The items of a page. Pointing at one, or a tap, shows how rare it is. */
export const ItemGrid = <M>(
  h: Html.H<M>,
  options: {
    readonly page: CollectionLogPage;
    readonly owned: OwnedItems;
    readonly atlas: Atlas;
    /** Shows the player's luck next to the drop rates. */
    readonly killCounts?: KillCounts | undefined;
    /** Who has how many of an item, in the log of a group. */
    readonly sharesOf?: (id: number) => ReadonlyArray<Detail> | undefined;
  },
) => {
  const { page, owned, atlas, killCounts, sharesOf } = options;
  const triggerId = (id: number) => h.id("item", `${id}`);

  return Tips(h, {
    key: page.name,
    props: { opensOnTap: true },
    view: (tips) => {
      const shown = page.items.find((id) => triggerId(id) === tips.shownId);
      return h.div
        .class("contents")
        .onMount(LoadDropRates())
        .children(
          ScrollArea(h, {
            // The rest of the panel, which no page makes any higher on a phone.
            class: "min-h-0 max-lg:shrink-0 max-lg:basis-18",
            contentClass:
              "grid grid-cols-3 content-start justify-items-center p-1 @xl:grid-cols-6",
            // Lazy, as the whole grid is drawn again for each tooltip.
            children: page.items.map((id) => {
              const quantity = owned.get(id)?.quantity ?? 0;
              return tips
                .trigger(h.a.key(`${id}`).id(triggerId(id)))
                .attrs({
                  href: wikiUrl(itemName(id)),
                  "aria-label": itemLabel(id, quantity),
                  ...newTab,
                })
                .class("relative hover:brightness-125")
                .children(
                  quantity > 1 &&
                    h.span
                      .class(
                        "absolute left-0 top-0 z-10 text-game text-osrs-yellow",
                      )
                      .children(`${quantity}`),
                  h.lazy(LogIcon, atlas, id, quantity > 0),
                );
            }),
          }),
          tips.positioner(h.div).children(
            tips.popup(h.div).children(
              shown !== undefined &&
                ItemDetails(h, {
                  id: shown,
                  owned: owned.get(shown),
                  killCounts,
                  shares: sharesOf?.(shown),
                }),
              shown !== undefined &&
                tips.isTapped &&
                WikiLink(h, itemName(shown)),
            ),
          ),
        );
    },
  });
};
