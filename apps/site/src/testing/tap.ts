import type { Html } from "effect/ui/html";

/** What a finger sends with a click, for `play.fire`. */
export const TAP: Html.ClickPayload = {
  button: 0,
  x: 0,
  y: 0,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "touch",
  clickCount: 1,
};
