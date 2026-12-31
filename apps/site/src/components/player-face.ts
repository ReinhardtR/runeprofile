import type { Html } from "effect/ui/html";

/**
 * The head of a player's model, beside their name. About two kilobytes, drawn by
 * the API. The size is on the box: a browser shows an image that failed when it
 * has a size of its own.
 */
export const PlayerFace = <M>(h: Html.H<M>, username: string) =>
  h.span
    .class("size-[34px] shrink-0 overflow-hidden rounded-[5px] bg-muted")
    .children(
      h.img.attrs({
        src: `/api/profiles/models/${encodeURIComponent(username)}/face`,
        alt: "",
        loading: "lazy",
        decoding: "async",
      }),
    );
