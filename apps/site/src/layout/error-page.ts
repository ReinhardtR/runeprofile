import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass, linkClass } from "@runeprofile/ui/button";

import { DISCORD_INVITE_URL, newTab } from "../components/external-links.ts";
import { HomeLink } from "./home-link.ts";
import { MessagePage } from "./message-page.ts";

/** Around one of these that isn't about the whole page. */
export const PartFrame = <M>(h: Html.H<M>) =>
  h.div.attr("data-part", "").class("h-full");

/**
 * Links that load a page anew, as nothing in here runs when the root failed
 * (Effect bug 12454).
 */
const NewHome = <M>(h: Html.H<M>) => HomeLink(h).attr("rel", "external");
const Reload = <M>(h: Html.H<M>) =>
  h.a
    .attrs({ href: "", rel: "external" })
    .class(buttonClass())
    .children("Try again");

/** For unexpected errors. What went wrong isn't shown to the player. */
export const ErrorPage = <M, R = never>(
  h: Html.H<M>,
  tryAgain?: View.Content<M, R>,
) =>
  MessagePage(h, {
    status: 500,
    title: "Something went wrong",
    text: h.p.children(
      "An unexpected error occurred while loading this page.",
      h.br,
      "Try again in a moment. If the problem persists, please report it on ",
      h.a
        .attrs({ href: DISCORD_INVITE_URL, ...newTab })
        .class(linkClass)
        .children("Discord"),
      ".",
    ),
    actions: [NewHome(h), tryAgain ?? Reload(h)],
  });

/** For a page that didn't come, and that tries again by itself. */
export const NoConnection = <M, R = never>(
  h: Html.H<M>,
  tryAgain?: View.Content<M, R>,
) =>
  MessagePage(h, {
    status: 500,
    title: "Couldn't load this page",
    text: h.p.children(
      "You may be offline, or the connection is very slow.",
      h.br,
      "The page comes by itself once you're back online.",
    ),
    actions: tryAgain ?? Reload(h),
  });
