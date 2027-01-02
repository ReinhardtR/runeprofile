import type { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";

import { AppRoute } from "../routes.ts";
import { Hint, NotFound } from "./not-found.ts";

/** For a name nobody made a profile with. */
export const PlayerNotFound = <M>(
  h: Html.H<M>,
  { username }: { readonly username: string },
) =>
  NotFound(h, {
    kind: "profile",
    name: username,
    search: {
      label: "Find a player",
      action: AppRoute.SearchPlayers.href(),
    },
    hints: [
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
    ],
  });
