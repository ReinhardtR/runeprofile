import { Effect } from "effect";
import { Component, Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

const SIZES = {
  small: "size-7 text-name",
  normal: "size-8.5 text-heading",
  large: "size-15 text-letter",
};

/** Until there is a picture, or when it's broken, the letter shows. */
const CoverLetter = Mount.make("CoverLetter", {}, (image: HTMLImageElement) => {
  const cover = () => {
    if (image.naturalWidth > 0) image.dataset["loaded"] = "";
  };
  cover();
  return Effect.acquireRelease(
    Effect.sync(() => image.addEventListener("load", cover)),
    () => Effect.sync(() => image.removeEventListener("load", cover)),
  ).pipe(Effect.as(Component.noop));
});

/** A player's face, or the first letter of their name until it is there. */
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
          .key(options.picture)
          .class(
            "absolute inset-0 size-full bg-picked object-cover opacity-0 data-loaded:opacity-100",
          )
          .attrs({ src: options.picture, alt: "", loading: "lazy" })
          .onMount(CoverLetter()),
    );
