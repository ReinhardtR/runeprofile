import logo from "#assets/misc/logo.webp";
import { Schema } from "effect";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
import { SearchIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";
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
      h.a
        .attr("href", AppRoute.Home.href())
        .class("flex items-center gap-x-2")
        .children(
          h.img.attrs({ src: logo, alt: "", width: "42", height: "42" }),
          h.span
            .class(
              "flex flex-col text-lg font-black leading-none tracking-wide",
            )
            .children(
              h.span.class("text-primary").children("RUNE"),
              h.span.class("text-secondary-foreground").children("PROFILE"),
            ),
        ),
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
  return h.div.class("flex min-h-screen max-lg:flex-col").children(
    TopRow(h, {
      key: "phone",
      props: { class: "bg-card px-5 py-3 lg:hidden" },
    }),
    h.aside
      .class(
        "flex shrink-0 flex-col gap-y-6 bg-card p-5 text-sm max-lg:order-2 lg:sticky lg:top-0 lg:h-screen lg:w-[320px] lg:overflow-y-auto lg:border-r",
      )
      .children(
        TopRow(h, { key: "aside", props: { class: "max-lg:hidden" } }),
        problem &&
          h.p
            .attr("role", "alert")
            .class("rounded-md border border-destructive p-3 text-foreground")
            .children(problem),
        sidebar,
      ),
    h.main
      .class("min-w-0 flex-1 overflow-x-clip lg:flex lg:items-center")
      .children(main),
  );
};

export const Notice = <M, R = never>(
  h: Html.H<M>,
  text: string,
  tryAgain?: View.Content<M, R>,
) =>
  h.div
    .class(
      "flex min-h-[70vh] w-full flex-col items-center justify-center gap-y-4 text-muted-foreground",
    )
    .children(text, tryAgain);
