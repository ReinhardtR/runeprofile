import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { AlertIcon, CheckCircleIcon, InfoIcon, WarningIcon } from "./icons.ts";

const VARIANTS = {
  info: {
    icon: InfoIcon,
    box: "border-border bg-card text-card-foreground",
    color: "text-primary",
  },
  warning: {
    icon: WarningIcon,
    box: "border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-500",
    color: "text-amber-500",
  },
  destructive: {
    icon: AlertIcon,
    box: "border-destructive/50 bg-destructive/10 text-destructive",
    color: "text-destructive",
  },
  success: {
    icon: CheckCircleIcon,
    box: "border-green-500/50 bg-green-500/10 text-green-600 dark:text-green-400",
    color: "text-green-500",
  },
};
export type AlertVariant = keyof typeof VARIANTS;

export const Alert = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: {
    readonly variant: AlertVariant;
    readonly role?: "note";
    readonly icon?: typeof InfoIcon;
    readonly title: string;
    readonly text: string;
    readonly children?: C;
  },
) => {
  const { icon, box, color } = VARIANTS[options.variant];
  return h.div
    .attr("role", options.role ?? "alert")
    .class(
      "relative grid w-full grid-cols-[calc(var(--spacing)*5)_1fr] items-start gap-x-3 gap-y-1 rounded-lg border px-4.5 pb-6 pt-3.5 text-sm shadow-xl",
      box,
    )
    .children(
      (options.icon ?? icon)(h).class("size-5 shrink-0 translate-y-0.5", color),
      h.p
        .class(
          "col-start-2 min-h-4 text-base font-bold tracking-tight text-secondary-foreground",
        )
        .children(options.title),
      h.p.class("col-start-2 text-sm leading-relaxed").children(options.text),
      options.children,
    );
};
