import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import { COLLECTION_LOG_TABS } from "@runeprofile/runescape";
import { ChevronDownIcon, CloseIcon } from "@runeprofile/ui/icons";

import {
  findPage,
  ownedItems,
  pageProgress,
  progressClass,
} from "./owned-items.ts";
import { CurrentPage, PageList, TabList } from "./page-list.ts";

const Plate = Html.ref("Plate", "button");

const focus = (ref: typeof Plate) =>
  HtmlCommand.Focus.make({ ref, options: { preventScroll: true } }).pipe(
    Command.asNoop,
  );

const Message = UiSchema.TaggedEnum({
  ClickedPlate: {},
  PressedEscape: {},
  PickedTab: { tabName: Schema.String },
  PickedPage: { pageName: Schema.String },
});

export const LogViewEvents = UiSchema.TaggedEnum({
  PickedPage: { pageName: Schema.String },
});

/**
 * A collection log, open on one page, inside its panel. Without room for the
 * tabs and pages next to the items, they take the place of the items until a
 * page is picked.
 */
export const LogView = Html.component({
  name: "LogView",
  props: Schema.Struct({
    pageName: Schema.String,
    items: Profile.fields.items,
  }),
  model: Schema.Struct({
    /** The tab whose pages are in the place of the items. */
    listedTab: Schema.NullOr(Schema.String),
  }),
  message: Message,
  events: LogViewEvents,
  slots: [
    /** Under the name of the page. */
    "counts",
    /** Next to how many are obtained. */
    "extra",
    "grid",
  ],
  restore: false,
}).make({
  init: () => ({ listedTab: null }),
  update: ($, message) => {
    const isListed = $.model.listedTab !== null;
    const close = () =>
      isListed ? $.set({ listedTab: null }).run(focus(Plate)) : $.set($.model);
    const pick = (pageName: string | undefined) =>
      pageName === undefined || pageName === $.props.pageName
        ? close()
        : close().emit(LogViewEvents.PickedPage({ pageName }));

    return Message.match(message, {
      ClickedPlate: () => {
        const current = findPage($.props.pageName);
        return isListed || !current
          ? close()
          : $.set({ listedTab: current.tab.name }).run(focus(CurrentPage));
      },
      PressedEscape: close,
      PickedTab: ({ tabName }) => {
        if (isListed) return $.set({ listedTab: tabName });
        const tab = COLLECTION_LOG_TABS.find(({ name }) => name === tabName);
        return pick(tab?.pages[0]?.name);
      },
      PickedPage: ({ pageName }) => pick(pageName),
    });
  },
  subscriptions: ({ model }) =>
    model.listedTab === null
      ? []
      : [
          HtmlSubscription.shortcuts([
            { key: "Escape", message: Message.PressedEscape() },
          ]),
        ],
  view: (h, { listedTab }) => {
    const selected = findPage(h.props.pageName);
    if (!selected) return h.div;

    const { page } = selected;
    const isListed = listedTab !== null;
    const tab =
      COLLECTION_LOG_TABS.find(({ name }) => name === listedTab) ??
      selected.tab;
    const owned = ownedItems(h.props.items);
    const progress = pageProgress(page, owned);

    return h.div
      .class(
        "flex min-w-0 flex-1 flex-col px-1.5 pb-1 pt-2 lg:h-full @xl:px-0 @xl:pb-0 @xl:pt-0.5",
      )
      .children(
        h.button
          .ref(Plate)
          .attrs({ type: "button", "aria-expanded": `${isListed}` })
          .on("click", Message.ClickedPlate())
          .class(
            "osrs-plate flex h-13 w-full shrink-0 cursor-pointer items-center justify-center text-game font-bold @xl:hidden",
          )
          .children(
            h.span
              .class("-my-1 line-clamp-2 py-0.5 leading-none")
              .children(page.name),
            (isListed ? CloseIcon(h) : ChevronDownIcon(h)).class("ml-1 size-6"),
          ),
        // The items stay where they are under the list, so the size stays too.
        h.div
          .class(
            "grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] @xl:grid-cols-[260px_minmax(0,1fr)]",
          )
          .children(
            TabList(h, {
              tab,
              isListed,
              onPick: (tabName) => Message.PickedTab({ tabName }),
            }),
            PageList(h, {
              tab,
              page,
              owned,
              isListed,
              onPick: (pageName) => Message.PickedPage({ pageName }),
            }),
            h.div
              .class(
                "col-start-1 row-span-full flex min-h-0 min-w-0 flex-col border-2 border-osrs-groove @xl:col-start-2 @xl:row-start-2 @xl:border-r-0 @xl:border-b-0",
                isListed && "@max-xl:invisible",
              )
              .children(
                h.header
                  .class(
                    "relative border-b-2 border-osrs-groove p-1 text-game-lg leading-none",
                  )
                  .children(
                    h.h3
                      .class(
                        "hidden text-game-xl font-bold leading-none @xl:block",
                      )
                      .children(page.name),
                    h.slots.counts,
                    h.div
                      .class("flex items-center justify-between")
                      .children(
                        h.p(
                          "Obtained: ",
                          h.span
                            .class(
                              progressClass(progress) ?? "text-osrs-yellow",
                            )
                            .children(`${progress.obtained}/${progress.total}`),
                        ),
                        h.slots.extra,
                      ),
                  ),
                h.slots.grid,
              ),
          ),
      );
  },
});
