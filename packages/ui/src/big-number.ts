import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** A number that says a lot by itself, and what it counts. */
export const BigNumber = <M, R = never>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly value: string;
    readonly icon: View.Content<M, R>;
  },
) =>
  h.div
    .key(options.label)
    .class("flex items-center gap-3.5 rounded-box border bg-card px-4 py-3.5")
    .children(
      options.icon,
      h.dl
        .class("min-w-0")
        .children(
          h.dt
            .class("text-xs font-semibold text-number-label")
            .children(options.label),
          h.dd
            .class("text-big text-number tabular-nums")
            .children(options.value),
        ),
    );
