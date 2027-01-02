import { Effect } from "effect";
import { Component, Mount } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToggleGroup } from "effect/ui/kit";

import {
  COLLECTION_LOG_TABS,
  type CollectionLogPage,
  type CollectionLogTab,
} from "@runeprofile/runescape";

import { ScrollArea } from "../components/scroll-area.ts";
import { type OwnedItems, pageProgress, progressClass } from "./owned-items.ts";

export const CurrentPage = Html.ref("CurrentPage", "button");

/** `scrollIntoView` would move the page around the list too. */
const ScrollToMiddle = Mount.make(
  "ScrollToMiddle",
  {},
  (row: HTMLButtonElement) =>
    Effect.sync(() => {
      const list = row.closest("[data-scroll='content']");
      if (list) {
        const { top, height } = list.getBoundingClientRect();
        const ofRow = row.getBoundingClientRect();
        list.scrollTop += ofRow.top - top - (height - ofRow.height) / 2;
      }
      return Component.noop;
    }),
);

/** The sections of the log. */
export const TabList = <M>(
  h: Html.H<M>,
  options: {
    readonly tab: CollectionLogTab;
    /** In place of the items, where there is no room next to them. */
    readonly isListed: boolean;
    readonly onPick: (tabName: string) => M;
  },
) =>
  ToggleGroup(h, {
    key: "tabs",
    props: {
      value: [options.tab.name],
      items: COLLECTION_LOG_TABS.map(({ name }) => ({ value: name })),
    },
    onEmit: ({ value: [tabName] }) =>
      tabName === undefined ? undefined : options.onPick(tabName),
    view: (group) =>
      group
        .root(h.div)
        .attr("aria-label", "Collection log section")
        .class(
          "col-span-full row-start-1 flex-wrap gap-x-1 @xl:flex",
          options.isListed ? "flex" : "hidden",
        )
        .children(
          COLLECTION_LOG_TABS.map(({ name }) =>
            group
              .item({ element: h.button.key(name), value: name })
              .class(
                "min-h-9 flex-[1_0_auto] cursor-pointer truncate rounded-t-control border-x border-t-2 border-osrs-dark-border bg-osrs-tab px-2 text-center text-[20px] outline-osrs-orange -outline-offset-2 hover:bg-osrs-tab-selected/60 data-pressed:border-osrs-border data-pressed:bg-osrs-tab-selected @xl:min-h-0 @xl:flex-1",
              )
              .children(name),
          ),
        ),
  });

/** The pages of a section, colored by how complete they are. */
export const PageList = <M>(
  h: Html.H<M>,
  options: {
    readonly tab: CollectionLogTab;
    /** The one that is open, which can be in another section. */
    readonly page: CollectionLogPage;
    readonly owned: OwnedItems;
    /** In place of the items, where there is no room next to them. */
    readonly isListed: boolean;
    readonly onPick: (pageName: string) => M;
  },
) => {
  const { tab, page: current, owned, isListed, onPick } = options;
  return ToggleGroup(h, {
    // A new section starts scrolled to the top.
    key: tab.name,
    props: {
      value: [current.name],
      items: tab.pages.map(({ name }) => ({ value: name })),
      orientation: "vertical",
    },
    // Nothing is pressed after a press on the page that is open.
    onEmit: ({ value: [pageName = current.name] }) => onPick(pageName),
    view: (group) =>
      group
        .root(h.div)
        .attr("aria-label", "Collection log page")
        .class(
          // No higher than what is there already, however many pages it has.
          "col-start-1 row-start-2 border-2 border-osrs-groove contain-size @xl:flex @xl:border-x-0 @xl:border-b-0",
          isListed ? "flex" : "hidden",
        )
        .children(
          ScrollArea(h, {
            contentClass: "flex flex-col",
            children: tab.pages.map((page) => {
              const progress = pageProgress(page, owned);
              const row = group
                .item({ element: h.button.key(page.name), value: page.name })
                .class(
                  "flex min-h-10 shrink-0 cursor-pointer items-center gap-2 px-2 text-start text-[20px] outline-osrs-orange -outline-offset-2 odd:bg-white/5 hover:bg-white/20 data-pressed:bg-white/15 @xl:min-h-0 @xl:px-1",
                  progressClass(progress),
                )
                .children(
                  h.span
                    .class(
                      // "Hard Treasure Trails (Rare)" has to end like that.
                      "min-w-0 flex-1 @max-xl:py-1 @max-xl:leading-none @xl:truncate",
                    )
                    .children(page.name),
                  h.span
                    .class("text-game-lg @xl:hidden")
                    .children(`${progress.obtained}/${progress.total}`),
                );
              if (page.name !== current.name) return row;
              const currentRow = row.ref(CurrentPage);
              return isListed
                ? currentRow.onMount(ScrollToMiddle())
                : currentRow;
            }),
          }),
        ),
  });
};
