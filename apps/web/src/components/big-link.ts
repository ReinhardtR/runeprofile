import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

import { DISCORD_INVITE_URL, newTab } from "./external-links.ts";
import { DiscordIcon } from "./icons.ts";

/** A link that looks like a wide button. */
export const BigLink = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly href: string;
    readonly isMain?: boolean;
    readonly children: C;
  },
) =>
  h.a
    .attrs(
      options.href.startsWith("/")
        ? { href: options.href }
        : { href: options.href, ...newTab },
    )
    .class(
      buttonClass({
        variant: options.isMain === true ? "primary" : "secondary",
      }),
      "w-52",
    )
    .children(options.children);

export const JoinDiscord = <M>(h: Html.H<M>) =>
  BigLink(h, {
    href: DISCORD_INVITE_URL,
    isMain: true,
    children: [DiscordIcon(h).class("size-5"), "Join the Discord"],
  });
