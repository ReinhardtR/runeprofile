import type { Html } from "effect/ui/html";

import { type ButtonVariant, buttonClass } from "@runeprofile/ui/button";
import type { PencilIcon } from "@runeprofile/ui/icons";

/** For where words would be too much. */
export const IconButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly icon: typeof PencilIcon;
    readonly variant?: ButtonVariant;
    readonly onClick: () => M;
  },
) =>
  h.button
    .key(options.label)
    .class(
      buttonClass({ variant: options.variant ?? "ghost", size: "smallIcon" }),
    )
    .attrs({
      type: "button",
      "aria-label": options.label,
      title: options.label,
    })
    .on("click", options.onClick)
    .children(options.icon(h).class("size-4"));
