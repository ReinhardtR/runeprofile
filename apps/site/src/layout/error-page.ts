import type { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
import { DISCORD_INVITE_URL, newTab } from "../components/external-links.ts";
import { HomeLink } from "./home-link.ts";
import { markStatus } from "./page-status.ts";

/**
 * For unexpected errors. What went wrong isn't shown to the player. Both links
 * load a page anew: nothing in here runs when the root failed (Effect bug
 * 12454).
 */
export const ErrorPage = <M>(h: Html.H<M>) =>
  markStatus(h, 500)
    .class(
      "flex flex-col gap-y-4 items-center justify-center min-h-screen px-4",
    )
    .children(
      h.p
        .class("text-2xl text-primary-foreground")
        .children("Something went wrong"),
      h.p.class("text-muted-foreground text-center").children(
        "An unexpected error occurred while loading this page.",
        h.br,
        "Try again in a moment. If the problem persists, please report it on ",
        h.a
          .attrs({ href: DISCORD_INVITE_URL, ...newTab })
          .class("text-secondary-foreground underline")
          .children("Discord"),
        ".",
      ),
      HomeLink(h).attr("rel", "external"),
      h.a
        .attrs({ href: "", rel: "external" })
        .class(buttonClass({ variant: "ghost" }))
        .children("Try again"),
    );
