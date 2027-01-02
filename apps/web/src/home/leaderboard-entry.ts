import type { Html } from "effect/ui/html";

import type { EventLeaderboards } from "@runeprofile/contract/site/metrics";
import {
  FRONTPAGE_EVENT_ITEM_NAMES,
  type FrontpageEvent,
} from "@runeprofile/runescape/frontpage-event";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { plural } from "@runeprofile/ui/numbers";
import { accountTypeIcon } from "@runeprofile/ui/sprites";
import type { TipParts } from "@runeprofile/ui/tips";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { ItemIcon } from "../components/item-icon.ts";
import { AppRoute } from "../routes.ts";
import { SupporterName } from "../supporter/supporter-name.ts";

export type Entry = EventLeaderboards["clog"][number];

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
  return h.span.class("flex max-w-full min-w-0 items-center gap-x-2").children(
    GameIcon(h, {
      src: accountTypeIcon(accountType.key),
      alt: accountType.name,
      size: 18,
      class: "shrink-0 drop-shadow-game",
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
      "font-runescape text-game leading-none solid-text-shadow",
      isClog && entry.obtained >= total ? "text-osrs-green" : "text-link",
    )
    .children(
      isClog ? `${entry.obtained}/${total}` : plural(entry.quantity, "purple"),
    );
};

export const ObtainedBar = <M>(
  h: Html.H<M>,
  options: { readonly board: Board; readonly entry: Entry },
) => {
  const { obtained } = options.entry;
  const total = options.board.itemIds.length;
  return h.div
    .class("h-1.5 w-full overflow-hidden rounded-full bg-sunken")
    .children(
      h.div
        .class(
          "h-full rounded-full",
          total > 0 && obtained >= total ? "bg-osrs-green" : "bg-primary",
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
            "truncate font-runescape text-game-lg text-osrs-white solid-text-shadow",
          )
          .children(entry.username),
        h.span
          .class("shrink-0 text-xs font-semibold text-muted-foreground")
          .children(
            `${entry.obtained}/${total} unique · ${entry.quantity} total`,
          ),
      ),
    ObtainedBar(h, { board, entry }),
    h.div
      .class("grid grid-cols-6 gap-1 rounded-control bg-sunken p-1.5")
      .children(
        board.itemIds.map((id) => {
          const name = FRONTPAGE_EVENT_ITEM_NAMES[id];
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
                class: quantity ? undefined : "opacity-20",
              }),
            );
        }),
      ),
  );
};
