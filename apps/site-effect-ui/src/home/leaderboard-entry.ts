import type { Html } from "effect/ui/html";

import type { EventLeaderboards } from "@runeprofile/contract/site/metrics";
import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import type { FrontpageEvent } from "@runeprofile/runescape/frontpage-event";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { GameIcon } from "../components/game-icon.ts";
import { ItemIcon } from "../components/item-icon.ts";
import { accountTypeIcon } from "../components/sprites.ts";
import type { TipParts } from "../components/tips.ts";
import { AppRoute } from "../routes.ts";
import { SupporterName } from "../supporter/supporter-name.ts";

export type Entry = (typeof EventLeaderboards.Type)["clog"][number];

/** The race to get every item, or the most purples. */
export interface Board {
  readonly name: "clog" | "purples";
  readonly itemIds: ReadonlyArray<number>;
}
export const boardOf = (event: FrontpageEvent, name: Board["name"]): Board => ({
  name,
  itemIds: name === "clog" ? event.clogItemIds : event.purpleItemIds,
});

export const Username = <M>(
  h: Html.H<M>,
  options: { readonly entry: Entry; readonly class: string },
) => {
  const { username, accountType, perks } = options.entry;
  return h.span.class("flex min-w-0 flex-row items-center gap-x-2").children(
    GameIcon(h, {
      src: accountTypeIcon(accountType.key),
      alt: accountType.name,
      size: 18,
      class: "shrink-0 drop-shadow-solid",
    }),
    SupporterName(h, {
      username,
      perks,
      class: `truncate font-runescape font-bold solid-text-shadow ${options.class}`,
    }),
  );
};

export const Score = <M>(
  h: Html.H<M>,
  options: { readonly board: Board; readonly entry: Entry },
) => {
  const { board, entry } = options;
  const total = board.itemIds.length;
  const isClog = board.name === "clog";
  return h.span
    .class(
      "font-runescape text-lg leading-none solid-text-shadow",
      isClog && entry.obtained >= total ? "text-osrs-green" : "text-[#C084FC]",
    )
    .children(
      isClog
        ? `${entry.obtained}/${total}`
        : `${entry.quantity} ${entry.quantity === 1 ? "purple" : "purples"}`,
    );
};

export const ObtainedBar = <M>(
  h: Html.H<M>,
  options: { readonly board: Board; readonly entry: Entry },
) => {
  const { obtained } = options.entry;
  const total = options.board.itemIds.length;
  return h.div
    .class("h-1.5 w-full overflow-hidden rounded-full bg-black/60")
    .children(
      h.div
        .class(
          "h-full rounded-full",
          total > 0 && obtained >= total ? "bg-osrs-green" : "bg-[#A855F7]",
        )
        .style({ width: `${total ? (obtained / total) * 100 : 0}%` }),
    );
};

/** To the player's profile, with the items they have when pointed at. */
export const EntryLink = <M>(
  h: Html.H<M>,
  tips: TipParts,
  options: { readonly id: string; readonly entry: Entry },
) =>
  tips
    .trigger(h.a.id(options.id))
    .attr(
      "href",
      AppRoute.Profile.href({ params: { username: options.entry.username } }),
    );

/** What belongs in the tip of an `EntryLink`. */
export const EntryItems = <M>(
  h: Html.H<M>,
  options: {
    readonly board: Board;
    readonly entry: Entry;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const { board, entry, atlas } = options;
  const total = board.itemIds.length;
  return h.div.class("flex w-64 flex-col gap-y-2").children(
    h.div
      .class("flex flex-row items-baseline justify-between gap-x-4")
      .children(
        h.span
          .class(
            "truncate font-runescape text-xl text-osrs-white solid-text-shadow",
          )
          .children(entry.username),
        h.span
          .class("shrink-0 text-xs font-semibold text-muted-foreground")
          .children(
            `${entry.obtained}/${total} unique · ${entry.quantity} total`,
          ),
      ),
    ObtainedBar(h, { board, entry }),
    h.div.class("grid grid-cols-6 gap-1 rounded-md bg-black/40 p-1.5").children(
      board.itemIds.map((id) => {
        const name = COLLECTION_LOG_ITEMS[id];
        const quantity =
          entry.items.find((item) => item.id === id)?.quantity ?? 0;
        return h.div
          .key(`${id}`)
          .attr("title", name)
          .class("relative flex items-center justify-center")
          .children(
            quantity > 1 &&
              h.p
                .class(
                  "absolute -top-0.5 left-0 z-20 font-runescape text-sm text-osrs-yellow solid-text-shadow",
                )
                .children(`${quantity}`),
            ItemIcon(h, {
              atlas,
              id,
              name: name ?? "Unknown",
              size: 34,
              class: quantity
                ? "drop-shadow-2xl"
                : "opacity-20 drop-shadow-2xl",
            }),
          );
      }),
    ),
  );
};
