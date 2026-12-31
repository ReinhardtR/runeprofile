import type { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { UserIcon } from "@runeprofile/ui/icons";

import { AppRoute } from "../routes.ts";
import { HomeLink } from "./home-link.ts";
import { MessagePage } from "./message-page.ts";

/** For a name nobody made a profile with. */
export const PlayerNotFound = <M>(
  h: Html.H<M>,
  options: { readonly username: string },
) =>
  MessagePage(h, {
    status: 404,
    icon: UserIcon,
    title: "Account not found",
    text: [
      h.p.children(
        "No profile found for ",
        h.span.class("text-mark").children(options.username),
        ". Make sure you have updated your profile using the plugin.",
        h.br,
        "If needed you can follow the guide ",
        h.a
          .attr("href", AppRoute.Guide.href())
          .class(linkClass)
          .children("here"),
        ".",
      ),
      h.p.children(
        "Recently changed your name? Log in with the plugin on to update it. If your new name was used by another account, your profile can stay under your old name until we confirm the change.",
      ),
    ],
    actions: HomeLink(h),
  });
