import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Autocomplete, Popover } from "effect/ui/kit";

import { Profile } from "@runeprofile/contract/site/profiles";
import { COLLECTION_LOG_TABS } from "@runeprofile/runescape";
import { ChevronDownIcon, SearchIcon } from "@runeprofile/ui/icons";
import { overPageClass, popupClass } from "@runeprofile/ui/layers";
import { optionClass } from "@runeprofile/ui/options";

import { bestMatches } from "../components/best-matches.ts";
import { pickable, pickedName } from "../components/pickable.ts";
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
              "osrs-plate flex w-full shrink-0 cursor-pointer items-center justify-center text-game font-bold",
            )
            .children(
              h.span.class("truncate").children(h.props.pageName),
              ChevronDownIcon(h).class("ml-1 size-6"),
            ),
          popover
            .portal(h.div)
            ?.class(overPageClass)
            .children(
              popover.positioner(h.div).children(
                popover
                  .popup(h.div)
                  .class(popupClass, "w-(--anchor-width) overflow-hidden")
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
          SearchIcon(h).class("mr-2 size-4 shrink-0 text-muted-foreground"),
          search
            .input(h.input)
            .attrs({
              // A popover opened by touch doesn't focus a field by itself.
              autofocus: "",
              placeholder: "Search page...",
              "aria-label": "Search page",
            })
            .class(
              "h-11 w-full bg-transparent text-base outline-none placeholder:text-faint-foreground md:text-sm",
            ),
        ),
        search
          .empty(h.div)
          .children(
            h.p
              .class("p-6 text-center text-muted-foreground")
              .children("No page found"),
          ),
        search
          .list(h.div)
          .attr("aria-label", "Pages")
          .class("max-h-80 overflow-y-auto p-1.5")
          .children(
            search.groups.map(({ key = "", items }) =>
              search.group({ element: h.div, group: key }).children(
                search
                  .groupLabel({ element: h.div, group: key })
                  .class(
                    "px-2.5 pt-2 pb-1 text-xs font-semibold text-faint-foreground",
                  )
                  .children(key),
                items.map(({ value }) =>
                  search
                    .item({ element: h.div, value })
                    .class(optionClass, toneOf(value))
                    .children(value),
                ),
              ),
            ),
          ),
      ),
  });
};
