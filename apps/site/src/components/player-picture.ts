import type { Html } from "effect/ui/html";

/**
 * Drawn by the API, from the model they sent. Has no size of its own, so
 * nothing is there when it fails: give it a box.
 */
export const PlayerPicture = <M>(
  h: Html.H<M>,
  username: string,
  picture: "face" | "portrait",
) =>
  h.img.attrs({
    src: `/api/profiles/models/${encodeURIComponent(username)}/${picture}`,
    alt: "",
    decoding: "async",
  });

/** For beside a name, in a list. */
export const PlayerFace = <M>(h: Html.H<M>, username: string) =>
  h.span
    .class("size-[34px] shrink-0 overflow-hidden rounded-[5px] bg-muted")
    .children(PlayerPicture(h, username, "face").attr("loading", "lazy"));
