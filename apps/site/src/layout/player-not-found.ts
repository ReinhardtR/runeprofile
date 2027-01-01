import type { Html } from "effect/ui/html";

import { buttonClass, linkClass } from "@runeprofile/ui/button";
import { SearchFrame, searchInputClass } from "@runeprofile/ui/search-field";

import { TakeCursor } from "../browser/take-cursor.ts";
import { AppRoute } from "../routes.ts";
import { containerClass } from "./container.ts";
import { Footer } from "./footer.ts";
import { Header } from "./header.ts";
import { markStatus } from "./page-status.ts";

const Hint = <M>(h: Html.H<M>, question: string) =>
  h.div
    .class("flex flex-col gap-y-1 border-t pt-4 text-muted-foreground")
    .children(h.h2.class("font-semibold text-foreground").children(question));

/** For a name nobody made a profile with. */
export const PlayerNotFound = <M>(
  h: Html.H<M>,
  options: { readonly username: string },
) => {
  const username = options.username.trim();
  return markStatus(h, 404).children(
    Header(h, {}),
    h.main.class(containerClass, "min-h-svh pt-10 pb-16 md:pt-16").children(
      h.div.class("mx-auto flex max-w-lg flex-col gap-y-5").children(
        h.div
          .class("flex flex-col gap-y-1")
          .children(
            h.h1
              .class("text-page text-mark [overflow-wrap:anywhere]")
              .children(`No profile called ${username || "that"}`),
            h.p
              .class("text-muted-foreground")
              .children("Is the name spelled right?"),
          ),
        // To the page that searches, also before the code is there.
        h.form
          .attrs({ action: AppRoute.SearchPlayers.href(), role: "search" })
          .class("flex gap-x-2")
          .children(
            SearchFrame(h, {
              input: h.input
                .attrs({
                  type: "text",
                  name: "q",
                  value: username,
                  placeholder: "Find a player",
                  "aria-label": "Find a player",
                  autocomplete: "off",
                  autocapitalize: "none",
                  spellcheck: "false",
                  enterkeyhint: "search",
                })
                .onMount(TakeCursor())
                .class(searchInputClass),
            }).class("min-w-0 max-w-none! flex-1"),
            h.button
              .attr("type", "submit")
              .class(buttonClass({ variant: "primary" }))
              .children("Search"),
          ),
        Hint(h, "Is this you?").children(
          h.p.children(
            "Install the plugin and log in to the game once. ",
            h.a
              .attr("href", AppRoute.Guide.href())
              .class(linkClass)
              .children("How to do that"),
          ),
        ),
        Hint(h, "Changed your name?").children(
          h.p.children(
            "Log in with the plugin on. Did someone else use your new name before? Then your profile stays under your old name until we have checked it.",
          ),
        ),
      ),
    ),
    Footer(h),
  );
};
