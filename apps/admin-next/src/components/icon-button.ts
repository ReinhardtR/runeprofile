import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import type { PencilIcon } from "@runeprofile/ui/icons";

/** For in a row, where the words would be too much. */
export const IconButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly icon: typeof PencilIcon;
    readonly onClick: () => M;
  },
) =>
  h.button
    .key(options.label)
    .class(buttonClass({ variant: "ghost", size: "smallIcon" }))
    .attrs({
      type: "button",
      "aria-label": options.label,
      title: options.label,
    })
    .on("click", options.onClick)
    .children(options.icon(h).class("size-4"));
