import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { InboxIcon, LoaderIcon, WarningIcon } from "./icons.ts";

const boxClass =
  "flex flex-col items-center justify-center gap-2.5 px-4 py-10 text-center";
const iconClass = "size-6.5 text-faint-foreground";

/** In place of a list without anything in it. */
export const Nothing = <M>(
  h: Html.H<M>,
  text: string,
  options?: {
    readonly icon?: typeof InboxIcon;
    readonly hint?: string | undefined;
  },
) =>
  h.div
    .class(boxClass)
    .children(
      (options?.icon ?? InboxIcon)(h).class(iconClass),
      h.p.class("font-semibold").children(text),
      options?.hint !== undefined &&
        h.p.class("text-muted-foreground").children(options.hint),
    );

/** In place of what is on its way. */
export const Loading = <M>(h: Html.H<M>, text = "Loading…") =>
  h.div
    .class(boxClass)
    .attr("role", "status")
    .children(
      LoaderIcon(h).class(iconClass, "motion-safe:animate-spin"),
      h.p.class("text-muted-foreground").children(text),
    );

/** In place of what couldn't be loaded. */
export const NotLoaded = <M, R = never>(
  h: Html.H<M>,
  text: string,
  tryAgain: View.Content<M, R>,
) =>
  h.div
    .class(boxClass)
    .children(
      WarningIcon(h).class("size-6.5 text-danger"),
      h.p.class("font-semibold").attr("role", "alert").children(text),
      tryAgain,
    );
