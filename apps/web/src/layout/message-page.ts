import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { WarningIcon } from "@runeprofile/ui/icons";

import { markStatus } from "./page-status.ts";

/** In place of a page that can't be shown, or of a part of one. */
export const MessagePage = <M, R = never>(
  h: Html.H<M>,
  options: {
    readonly status: 404 | 500;
    /** A page has something else in it when nobody has made it yet. */
    readonly icon?: typeof WarningIcon;
    readonly title: string;
    readonly text?: View.Input<M>;
    readonly actions: View.Input<M, R>;
  },
) => {
  const { actions, icon = WarningIcon, status, text, title } = options;
  return markStatus(h, status)
    .class(
      "flex min-h-svh flex-col items-center justify-center gap-4 px-4 text-center in-data-part:min-h-full in-data-part:py-4",
    )
    .children(
      icon(h).class("size-8 text-faint-foreground"),
      h.h1.class("text-page").children(title),
      text !== undefined &&
        h.div
          .class("flex max-w-lg flex-col gap-3 text-muted-foreground")
          .children(text),
      h.div.class("mt-2 flex flex-wrap justify-center gap-2").children(actions),
    );
};
