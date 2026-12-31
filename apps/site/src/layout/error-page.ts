import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
import { DISCORD_INVITE_URL, newTab } from "../components/external-links.ts";
import { HomeLink } from "./home-link.ts";
import { markStatus } from "./page-status.ts";

const Page = <M>(h: Html.H<M>) =>
  markStatus(h, 500).class(
    "flex flex-col gap-y-4 items-center justify-center min-h-screen px-4 in-data-part:min-h-full in-data-part:py-4",
  );

/** Around one of these that isn't about the whole page. */
export const PartFrame = <M>(h: Html.H<M>) =>
  h.div.attr("data-part", "").class("h-full");

const Title = <M>(h: Html.H<M>) =>
  h.p.class("text-2xl text-primary-foreground text-center");

const Text = <M>(h: Html.H<M>) =>
  h.p.class("text-muted-foreground text-center");

/**
 * Links that load a page anew, as nothing in here runs when the root failed
 * (Effect bug 12454).
 */
const NewHome = <M>(h: Html.H<M>) => HomeLink(h).attr("rel", "external");
const Reload = <M>(h: Html.H<M>) =>
  h.a
    .attrs({ href: "", rel: "external" })
    .class(buttonClass({ variant: "ghost" }))
    .children("Try again");

/** For unexpected errors. What went wrong isn't shown to the player. */
export const ErrorPage = <M, R = never>(
  h: Html.H<M>,
  tryAgain?: View.Content<M, R>,
) =>
  Page(h).children(
    Title(h).children("Something went wrong"),
    Text(h).children(
      "An unexpected error occurred while loading this page.",
      h.br,
      "Try again in a moment. If the problem persists, please report it on ",
      h.a
        .attrs({ href: DISCORD_INVITE_URL, ...newTab })
        .class("text-secondary-foreground underline")
        .children("Discord"),
      ".",
    ),
    NewHome(h),
    tryAgain ?? Reload(h),
  );

/** For a page that didn't come, and that tries again by itself. */
export const NoConnection = <M, R = never>(
  h: Html.H<M>,
  tryAgain?: View.Content<M, R>,
) =>
  Page(h).children(
    Title(h).children("Couldn't load this page"),
    Text(h).children(
      "You may be offline, or the connection is very slow.",
      h.br,
      "The page comes by itself once you're back online.",
    ),
    tryAgain ?? Reload(h),
  );
