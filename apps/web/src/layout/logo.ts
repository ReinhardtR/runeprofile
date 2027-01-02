import logo from "#assets/misc/logo.webp";
import type { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";

const SIZES = {
  normal: { picture: "42", words: "text-name" },
  large: { picture: "50", words: "text-big leading-none" },
};

export const Logo = <M>(
  h: Html.H<M>,
  options: {
    readonly size?: keyof typeof SIZES;
    /** Leaves the words out where a phone has no room for them. */
    readonly isShortOnPhones?: boolean;
  } = {},
) => {
  const { isShortOnPhones, size = "normal" } = options;
  const { picture, words } = SIZES[size];
  return h.a
    .attr("href", AppRoute.Home.href())
    .class("flex w-fit shrink-0 items-center gap-2")
    .children(
      h.img
        .attrs({
          src: logo,
          alt: "RuneProfile",
          width: picture,
          height: picture,
        })
        .class("rounded-control"),
      h.span
        .attr("aria-hidden", "true")
        .class(
          "flex flex-col font-black tracking-wide",
          words,
          isShortOnPhones && "max-sm:hidden",
        )
        .children(
          h.span.class("text-link").children("RUNE"),
          h.span.class("text-mark").children("PROFILE"),
        ),
    );
};
