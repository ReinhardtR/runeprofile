import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** What is known about something: a word for it, and the answer. */
export const Facts = <M, R = never>(
  h: Html.H<M>,
  facts: ReadonlyArray<readonly [label: string, value: View.Input<M, R>]>,
) =>
  h.dl
    .class("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5")
    .children(
      facts.map(([label, value]) =>
        h.div
          .key(label)
          .class("contents")
          .children(
            h.dt.class("text-muted-foreground").children(label),
            h.dd.class("min-w-0").children(value),
          ),
      ),
    );
