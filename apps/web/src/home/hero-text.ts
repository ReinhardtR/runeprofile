import type { Html } from "effect/ui/html";

/** What the site is for, in one sentence. */
export const HeroText = <M>(h: Html.H<M>) =>
  h.p
    .class("text-base font-medium drop-shadow-solid")
    .children("Share your Old School RuneScape achievements");
