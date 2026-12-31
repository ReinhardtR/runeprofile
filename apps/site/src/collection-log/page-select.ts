import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Autocomplete, Popover } from "effect/ui/kit";

import { Profile } from "@runeprofile/contract/site/profiles";
import { COLLECTION_LOG_TABS } from "@runeprofile/runescape";

import { bestMatches } from "../components/best-matches.ts";
import { ChevronDownIcon, SearchIcon } from "../components/icons.ts";
import { pickable, pickedName } from "../components/pickable.ts";
import { popupBox } from "../components/popup.ts";
import {
  findPage,
  ownedItems,
  pageProgress,
  progressClass,
} from "./owned-items.ts";

const pagesFor = (query: string) =>
  COLLECTION_LOG_TABS.flatMap((tab) =>
    bestMatches(tab.pages, ({ name }) => name, query).map(({ name }) => ({
      ...pickable(name),
      group: tab.name,
    })),
  );

const Message = UiSchema.TaggedEnum({
  RequestedOpen: { isOpen: Schema.Boolean },
  Typed: { query: Schema.String },
  Picked: { pageName: Schema.String },
});

export const PageSelectEvents = UiSchema.TaggedEnum({
  PickedPage: { pageName: Schema.String },
});

/** Stands in for the tabs and page list where there is no room for them. */
export const PageSelect = Html.component({
  name: "PageSelect",
  props: Schema.Struct({
    pageName: Schema.String,
    items: Profile.fields.items,
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean, query: Schema.String }),
  message: Message,
  events: PageSelectEvents,
}).make({
  init: () => ({ isOpen: false, query: "" }),
  update: {
    RequestedOpen: (_, { isOpen }) => ({ isOpen, query: "" }),
    Typed: ($, { query }) => $.evolve({ query }),
    Picked: ($, { pageName }) =>
      $.evolve({ isOpen: false }).emit(
        PageSelectEvents.PickedPage({ pageName }),
      ),
  },
  view: (h, { isOpen, query }) =>
    Popover(h, {
      props: { open: isOpen, sideOffset: 4 },
      onEmit: {
        RequestedOpen: () => Message.RequestedOpen({ isOpen: true }),
        RequestedClose: () => Message.RequestedOpen({ isOpen: false }),
        Settled: () => undefined,
      },
      view: (popover) =>
        h.div.class("@xl:hidden").children(
          popover
            .trigger({ element: h.button })
            .attr("type", "button")
            .class(
              "osrs-plate flex w-full shrink-0 cursor-pointer items-center justify-center text-lg font-bold",
            )
            .children(
              h.span.class("truncate").children(h.props.pageName),
              ChevronDownIcon(h).class("ml-1 size-6"),
            ),
          popover
            .portal(h.div)
            ?.class("popup-layer")
            .children(
              popover.positioner(h.div).children(
                popover
                  .popup(h.div)
                  .class(
                    popupBox,
                    "w-(--anchor-width) overflow-hidden text-popover-foreground",
                  )
                  .children(PageSearch(h, { query, items: h.props.items })),
              ),
            ),
        ),
    }),
});

const PageSearch = (
  h: Html.H<typeof Message.Type>,
  options: {
    readonly query: string;
    readonly items: Profile["items"];
  },
) => {
  const owned = ownedItems(options.items);
  const toneOf = (pageName: string) => {
    const found = findPage(pageName);
    return found && progressClass(pageProgress(found.page, owned));
  };
  return Autocomplete(h, {
    props: {
      open: false,
      inline: true,
      value: options.query,
      items: pagesFor(options.query),
      filter: "none",
      autoHighlight: "always",
      keepHighlight: true,
    },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => undefined,
      Updated: ({ value, reason }) =>
        reason === "item-press"
          ? Message.Picked({ pageName: pickedName(value) })
          : Message.Typed({ query: value }),
      Highlighted: () => undefined,
      Settled: () => undefined,
    },
    view: (search) =>
      h.div.children(
        h.div.class("flex items-center border-b px-3").children(
          SearchIcon(h).class("mr-2 h-4 w-4 shrink-0 opacity-50"),
          search
            .input(h.input)
            .attrs({
              // A popover opened by touch doesn't focus a field by itself.
              autofocus: "",
              placeholder: "Search page...",
              "aria-label": "Search page",
            })
            .class(
              "flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground",
            ),
        ),
        search
          .empty(h.div)
          .children(
            h.p.class("py-6 text-center text-sm").children("No page found."),
          ),
        search
          .list(h.div)
          .attr("aria-label", "Pages")
          .class("max-h-[300px] overflow-y-auto overflow-x-hidden")
          .children(
            search.groups.map(({ key = "", items }) =>
              search
                .group({ element: h.div, group: key })
                .class("overflow-hidden p-1 text-foreground")
                .children(
                  search
                    .groupLabel({ element: h.div, group: key })
                    .class(
                      "px-2 py-1.5 text-xs font-medium text-muted-foreground",
                    )
                    .children(key),
                  items.map(({ value }) =>
                    search
                      .item({ element: h.div, value })
                      .class(
                        "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent",
                        toneOf(value) ??
                          "data-highlighted:text-accent-foreground",
                      )
                      .children(value),
                  ),
                ),
            ),
          ),
      ),
  });
};
