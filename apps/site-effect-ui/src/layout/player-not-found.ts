import type { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";
import { HomeLink } from "./home-link.ts";
import { markStatus } from "./page-status.ts";

/** For a name nobody made a profile with. */
export const PlayerNotFound = <M>(
  h: Html.H<M>,
  options: { readonly username: string },
) =>
  markStatus(h, 404)
    .class("flex flex-col gap-y-4 items-center justify-center min-h-screen")
    .children(
      h.p
        .class("text-2xl text-primary-foreground")
        .children("Account not found."),
      h.p
        .class("text-muted-foreground text-center")
        .children(
          "No profile found for ",
          h.span.class("text-secondary-foreground").children(options.username),
          ". Make sure you have updated your profile using the plugin.",
          h.br,
          "If needed you can follow the guide ",
          h.a
            .attr("href", AppRoute.Guide.href())
            .class("text-secondary-foreground underline")
            .children("here"),
          ".",
        ),
      h.p
        .class("max-w-md px-4 text-sm text-muted-foreground text-center")
        .children(
          "Recently changed your name? Log in with the plugin on to update it. If your new name was used by another account, your profile can stay under your old name until we confirm the change.",
        ),
      HomeLink(h),
    );
