import { Schema } from "effect";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { SearchIcon } from "@runeprofile/ui/icons";
import { Note } from "@runeprofile/ui/note";
import { Loading, NotLoaded } from "@runeprofile/ui/nothing";

import { Logo } from "../layout/logo.ts";
import { PlayerSearch, PlayerSearchMessage } from "../search/player-search.ts";

const Message = UiSchema.TaggedEnum({ PressedSearch: {} });

/** Instead of the site's header, which would sit on top of the profile. */
const TopRow = Html.component({
  name: "TopRow",
  props: Schema.Struct({ class: Schema.String }),
  model: Schema.Null,
  message: Message,
  reads: { search: PlayerSearch },
}).make({
  init: () => null,
  update: ($) => $.send(PlayerSearch, PlayerSearchMessage.OpenedSearch()),
  view: (h) =>
    h.div.class("flex items-center justify-between", h.props.class).children(
      Logo(h),
      h.button
        .attrs({ type: "button", "aria-label": "Search for a player" })
        .on("click", Message.PressedSearch())
        .class(buttonClass({ variant: "ghost", size: "icon" }))
        .children(SearchIcon(h).class("size-4")),
    ),
});

/** The choices on the side, next to what they will look like. */
export const CustomizeLayout = <
  M,
  Sidebar extends View.Children<M>,
  Main extends View.Children<M>,
>(
  h: Html.H<M>,
  options: {
    readonly problem: string | undefined;
    readonly sidebar: Sidebar;
    readonly main: Main;
  },
) => {
  const { problem, sidebar, main } = options;
  return h.div.class("flex min-h-svh max-lg:flex-col").children(
    TopRow(h, {
      key: "phone",
      props: { class: "bg-card px-5 py-3 lg:hidden" },
    }),
    h.aside
      .class(
        "flex shrink-0 flex-col gap-y-6 bg-card p-5 max-lg:order-2 max-lg:has-[[data-save-bar]]:pb-24 lg:sticky lg:top-0 lg:h-svh lg:w-80 lg:overflow-y-auto lg:border-r",
      )
      .children(
        TopRow(h, { key: "aside", props: { class: "max-lg:hidden" } }),
        problem &&
          Note(h, { variant: "danger", isAlert: true, children: problem }),
        sidebar,
      ),
    h.main
      .class("min-w-0 flex-1 overflow-x-clip lg:flex lg:items-center")
      .children(main),
  );
};

const Middle = <M>(h: Html.H<M>) =>
  h.div.class("flex min-h-[70vh] w-full items-center justify-center");

export const LoadingPreview = <M>(h: Html.H<M>) =>
  Middle(h).children(Loading(h));

export const BrokenPreview = <M, R = never>(
  h: Html.H<M>,
  text: string,
  tryAgain: View.Content<M, R>,
) => Middle(h).children(NotLoaded(h, text, tryAgain));
