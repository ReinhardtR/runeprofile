import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

const textClass = "py-6 text-center text-muted-foreground";

/** In place of a list without anything in it. */
export const Nothing = <M>(h: Html.H<M>, text: string) =>
  h.p.class(textClass).children(text);

/** In place of what couldn't be loaded. */
export const NotLoaded = <M, R = never>(
  h: Html.H<M>,
  text: string,
  tryAgain: View.Content<M, R>,
) =>
  h.div
    .class(textClass, "flex flex-col items-center gap-4")
    .children(h.p.attr("role", "alert").children(text), tryAgain);
