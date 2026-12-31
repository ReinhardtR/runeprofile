import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { lazyPart } from "../browser/lazy-part.ts";
import { PlayerSearch, PlayerSearchMessage } from "./player-search.ts";

const SearchDialog = lazyPart("SearchDialog", () =>
  import("./search-dialog.ts").then((module) => module.SearchDialog),
);

/** Loads the dialog before anyone asks for it. */
export const preloadSearch = () => SearchDialog.preload();

const Message = UiSchema.TaggedEnum({ PressedShortcut: {} });

/** Opens the search of a player, with the search buttons or Ctrl+K. */
export const SearchLauncher = Html.component({
  name: "SearchLauncher",
  model: Schema.Null,
  message: Message,
  reads: { search: PlayerSearch },
}).make({
  init: () => null,
  update: ($) => $.send(PlayerSearch, PlayerSearchMessage.ToggledSearch()),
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
  view: (h) => h.div.children(h.reads.search.wasOpened && SearchDialog(h, {})),
});
