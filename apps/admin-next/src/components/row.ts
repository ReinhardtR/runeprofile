import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/**
 * Something to decide about: what it is, what one needs to know for that, and
 * what can be done. The arrow keys go from one to the next.
 */
export const Row = <
  M,
  A extends View.Children<M>,
  B extends View.Children<M>,
  C extends View.Children<M>,
>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly title: A;
    readonly details: B;
    readonly actions: C;
  },
) =>
  h.li
    .key(options.key)
    .class("border-b border-line py-3 last:border-b-0")
    .children(
      h.div
        .attr("data-row", "")
        .class("flex flex-wrap items-center gap-4")
        .children(
          h.div
            .class("flex min-w-0 grow basis-64 flex-col gap-0.5")
            .children(
              h.div
                .class("flex flex-wrap items-center gap-x-2")
                .children(options.title),
              h.div
                .class(
                  "flex flex-wrap items-center gap-x-2 text-muted-foreground",
                )
                .children(options.details),
            ),
          h.div
            .class("flex shrink-0 items-center gap-2")
            .children(options.actions),
        ),
    );
