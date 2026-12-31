import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { brokenPart, page } from "../browser/page.ts";
import { CloseIcon } from "../components/icons.ts";
import { PlayerSearch, PlayerSearchMessage } from "./player-search.ts";

const SearchDialog = page("SearchDialog", () =>
  import("./search-dialog.ts").then((module) => module.SearchDialog),
);

/** Loads the dialog before anyone asks for it. */
export const preloadSearch = () => SearchDialog.preload();

const Message = UiSchema.TaggedEnum({ PressedShortcut: {}, PressedClose: {} });

type H = Html.H<typeof Message.Type>;

/** In place of the dialog, when that can't be loaded. */
const Overlay = (h: H, content: View.Content<typeof Message.Type>) =>
  h.div
    .class(
      "fixed inset-0 z-50 flex items-start justify-center bg-black/80 pt-[12vh]",
    )
    .children(
      h.div
        .attrs({ role: "dialog", "aria-label": "Search for a player" })
        .class(
          "relative w-full max-w-lg border bg-popover pb-4 pt-8 shadow-lg sm:rounded-lg",
        )
        .children(
          content,
          h.button
            .attrs({ type: "button", "aria-label": "Close" })
            .on("click", Message.PressedClose())
            .class(
              "absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100",
            )
            .children(CloseIcon(h).class("size-4")),
        ),
    );

/** Opens the search of a player, with the search buttons or Ctrl+K. */
export const SearchLauncher = Html.component({
  name: "SearchLauncher",
  model: Schema.Null,
  message: Message,
  reads: { search: PlayerSearch },
}).make({
  init: () => null,
  update: {
    PressedShortcut: ($) =>
      $.send(PlayerSearch, PlayerSearchMessage.ToggledSearch()),
    PressedClose: ($) =>
      $.send(PlayerSearch, PlayerSearchMessage.ClosedSearch()),
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      {
        key: "k",
        mod: true,
        whileTyping: true,
        whileModal: true,
        message: Message.PressedShortcut(),
      },
    ]),
  ],
  view: (h) => {
    const { isOpen, wasOpened } = h.reads.search;
    return h.div.children(
      wasOpened &&
        SearchDialog(h, {
          fallback: (result) => {
            const content = brokenPart(h, SearchDialog)(result);
            if (!AsyncResult.isFailure(result)) return content;
            return isOpen ? Overlay(h, content) : h.div;
          },
        }),
    );
  },
});
