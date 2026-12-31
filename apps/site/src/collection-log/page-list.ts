import type { Html } from "effect/ui/html";
import { ToggleGroup } from "effect/ui/kit";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape";

import { ScrollArea } from "../components/scroll-area.ts";
import {
  type LogPage,
  type OwnedItems,
  pageProgress,
  progressClass,
} from "./owned-items.ts";

const firstPageOf = (tabName: string | undefined) =>
  COLLECTION_LOG_TABS.find(({ name }) => name === tabName)?.pages[0]?.name;

/** The sections of the log. Picking one opens its first page. */
export const TabList = <M>(
  h: Html.H<M>,
  options: {
    readonly selected: LogPage;
    readonly onPick: (pageName: string) => M;
  },
) =>
  ToggleGroup(h, {
    key: "tabs",
    props: {
      value: [options.selected.tab.name],
      items: COLLECTION_LOG_TABS.map(({ name }) => ({ value: name })),
    },
    onEmit: ({ value }) => {
      const pageName = firstPageOf(value[0]);
      return pageName ? options.onPick(pageName) : undefined;
    },
    view: (group) =>
      group
        .root(h.div)
        .attr("aria-label", "Collection log section")
        .class("hidden gap-x-1 @xl:flex")
        .children(
          COLLECTION_LOG_TABS.map(({ name }) =>
            group
              .item({ element: h.button.key(name), value: name })
              .class(
                "flex-1 cursor-pointer truncate rounded-t-control border-x border-t-2 border-osrs-dark-border bg-osrs-tab px-2 text-center text-[20px] outline-none hover:bg-osrs-tab-selected/60 focus-visible:text-osrs-white data-pressed:border-osrs-border data-pressed:bg-osrs-tab-selected",
              )
              .children(name),
          ),
        ),
  });

/** The pages of the open section, colored by how complete they are. */
export const PageList = <M>(
  h: Html.H<M>,
  options: {
    readonly selected: LogPage;
    readonly owned: OwnedItems;
    readonly onPick: (pageName: string) => M;
  },
) => {
  const { tab, page } = options.selected;
  return ToggleGroup(h, {
    // A new section starts scrolled to the top.
    key: tab.name,
    props: {
      value: [page.name],
      items: tab.pages.map(({ name }) => ({ value: name })),
      orientation: "vertical",
    },
    onEmit: ({ value: [pageName] }) =>
      pageName ? options.onPick(pageName) : undefined,
    view: (group) =>
      group
        .root(h.div)
        .attr("aria-label", "Collection log page")
        .class("hidden w-[260px] shrink-0 @xl:flex")
        .children(
          ScrollArea(h, {
            contentClass: "flex flex-col",
            children: tab.pages.map((page) =>
              group
                .item({ element: h.button.key(page.name), value: page.name })
                .class(
                  "shrink-0 cursor-pointer truncate px-1 text-start text-[20px] outline-none odd:bg-white/5 hover:bg-white/20 focus-visible:bg-white/20 data-pressed:bg-white/15",
                  progressClass(pageProgress(page, options.owned)),
                )
                .children(page.name),
            ),
          }),
        ),
  });
};
