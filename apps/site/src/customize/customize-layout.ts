import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { SearchIcon } from "@runeprofile/ui/icons";
import { Note } from "@runeprofile/ui/note";
import { Loading, NotLoaded } from "@runeprofile/ui/nothing";

import { Logo } from "../layout/logo.ts";
import { AppRoute } from "../routes.ts";

/** Instead of the site's header, which would sit on top of the profile. */
const TopRow = <M>(h: Html.H<M>) =>
  h.div.class("flex items-center justify-between").children(
    Logo(h),
    h.a
      .attrs({
        href: AppRoute.SearchPlayers.href(),
        "aria-label": "Search for a player",
      })
      .class(buttonClass({ variant: "ghost", size: "icon" }))
      .children(SearchIcon(h).class("size-4")),
  );

/** The choices on the side, next to what they will look like. */
export const CustomizeLayout = <
  M,
  Sidebar extends View.Children<M>,
  Main extends View.Children<M>,
  Below extends View.Children<M> = readonly [],
>(
  h: Html.H<M>,
  options: {
    readonly problem: string | undefined;
    readonly sidebar: Sidebar;
    readonly main: Main;
    /** Below that, and on a phone below the choices too. */
    readonly below?: Below | undefined;
  },
) => {
  const { problem, sidebar, main, below } = options;
  return h.div
    .class(
      "flex min-h-svh flex-col lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[1fr_auto]",
    )
    .children(
      TopRow(h).class("bg-card px-5 py-3 lg:hidden"),
      h.aside
        .class(
          "flex shrink-0 flex-col gap-y-6 bg-card p-5 max-lg:order-2 max-lg:has-[[data-save-bar]]:pb-24 lg:sticky lg:top-0 lg:row-span-2 lg:h-svh lg:overflow-y-auto lg:border-r",
        )
        .children(
          TopRow(h).class("max-lg:hidden"),
          problem &&
            Note(h, { variant: "danger", isAlert: true, children: problem }),
          sidebar,
        ),
      h.main
        .class("flex min-w-0 flex-col justify-center overflow-x-clip")
        .children(main),
      below && h.div.class("min-w-0 max-lg:order-3").children(below),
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
