import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "./button.ts";
import { DISCORD_INVITE_URL, newTab } from "./external-links.ts";
import { DiscordIcon } from "./icons.ts";

/** A link that looks like a wide button. */
export const BigLink = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly href: string;
    readonly variant: "default" | "outline";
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
      buttonClass({ variant: options.variant, size: "lg" }),
      "mt-4 w-52 no-underline",
    )
    .children(options.children);

export const JoinDiscord = <M>(h: Html.H<M>) =>
  BigLink(h, {
    href: DISCORD_INVITE_URL,
    variant: "default",
    children: [DiscordIcon(h).class("mr-2 h-5 w-5"), "Join the Discord"],
  });
