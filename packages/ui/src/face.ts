import type { Html } from "effect/ui/html";

const SIZES = {
  small: "size-7 text-lg",
  normal: "size-8.5 text-xl",
  large: "size-15 text-4xl",
};

/** A player's face, over the first letter of their name for who has none. */
export const Face = <M>(
  h: Html.H<M>,
  options: {
    readonly username: string;
    readonly picture?: string | undefined;
    readonly size?: keyof typeof SIZES;
  },
) =>
  h.span
    .class(
      "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-control bg-picked font-runescape leading-none font-bold text-mark solid-text-shadow select-none",
      SIZES[options.size ?? "normal"],
    )
    .attr("aria-hidden", "true")
    .children(
      options.username.slice(0, 1).toUpperCase(),
      options.picture !== undefined &&
        h.img
          .class("absolute inset-0 size-full object-cover")
          .attrs({ src: options.picture, alt: "", loading: "lazy" }),
    );
