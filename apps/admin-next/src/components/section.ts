import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** A part of a page, or all of it: what it is, how many, and what it's about. */
export const Section = <
  M,
  A extends View.Children<M>,
  C extends View.Children<M>,
>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    /** Null while nobody knows. */
    readonly count: number | null;
    readonly hint: string;
    readonly actions: A;
    readonly children: C;
  },
) =>
  h.section
    .key(options.title)
    .class("flex flex-col gap-4")
    .children(
      h.header
        .class("flex items-end justify-between gap-4")
        .children(
          h.div(
            h.h1
              .class("flex items-baseline gap-2.5 text-heading")
              .children(
                options.title,
                h.span
                  .class(
                    "text-base font-medium tracking-normal text-faint-foreground tabular-nums",
                  )
                  .children(options.count !== null && `${options.count}`),
              ),
            h.p
              .class("mt-1 max-w-3xl text-muted-foreground")
              .children(options.hint),
          ),
          h.div
            .class("flex shrink-0 items-center gap-2")
            .children(options.actions),
        ),
      options.children,
    );
