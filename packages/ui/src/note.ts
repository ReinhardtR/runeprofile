import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { AlertIcon, CheckCircleIcon, InfoIcon, WarningIcon } from "./icons.ts";

const VARIANTS = {
  info: { icon: InfoIcon, box: "bg-card", color: "text-link" },
  warning: {
    icon: WarningIcon,
    box: "border-warning/30 bg-warning/10",
    color: "text-warning",
  },
  danger: {
    icon: AlertIcon,
    box: "border-danger/30 bg-danger/10",
    color: "text-danger",
  },
  success: {
    icon: CheckCircleIcon,
    box: "border-success/30 bg-success/10",
    color: "text-success",
  },
};
export type NoteVariant = keyof typeof VARIANTS;

/** Something to know, beside what it is about. */
export const Note = <M, C extends View.Children<M> | string>(
  h: Html.H<M>,
  options: {
    readonly variant: NoteVariant;
    /** Read out at once: for what wasn't there when the page opened. */
    readonly isAlert?: boolean;
    readonly icon?: typeof InfoIcon;
    readonly title?: string | undefined;
    readonly children: C;
  },
) => {
  const { box, color, icon } = VARIANTS[options.variant];
  return h.div
    .attr("role", options.isAlert === true ? "alert" : "note")
    .class("flex items-start gap-3 rounded-box border px-4 py-3", box)
    .children(
      (options.icon ?? icon)(h).class("mt-0.5 size-4 shrink-0", color),
      h.div
        .class("min-w-0 text-muted-foreground")
        .children(
          options.title !== undefined &&
            h.p
              .class("mb-1 text-title text-foreground")
              .children(options.title),
          options.children,
        ),
    );
};
