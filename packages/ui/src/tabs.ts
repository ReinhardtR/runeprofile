import type { Html } from "effect/ui/html";

import { Tag } from "./tag.ts";

/** Tabs that are in the address, so they are links. */
export const TabLinks = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly tabs: ReadonlyArray<{
      readonly label: string;
      readonly count?: string | undefined;
      /** What there is to do in it. */
      readonly todo?: string | undefined;
      readonly href: string;
      readonly isOpen: boolean;
    }>;
  },
) =>
  h.nav
    .class(
      "flex gap-6 overflow-x-auto shadow-[inset_0_-1px_var(--color-border)] [scrollbar-width:none]",
    )
    .attr("aria-label", options.label)
    .children(
      options.tabs.map(({ count, href, isOpen, label, todo }) =>
        h.a
          .key(label)
          .class(
            "flex h-control items-center gap-2 border-b-2 border-transparent font-semibold whitespace-nowrap text-muted-foreground -outline-offset-2 hover:text-foreground aria-[current=page]:border-mark aria-[current=page]:text-foreground",
          )
          .attrs({ href, "aria-current": isOpen ? "page" : undefined })
          .children(
            label,
            count !== undefined &&
              h.span
                .class("font-medium text-faint-foreground tabular-nums")
                .children(count),
            todo !== undefined && Tag(h, todo, "warning"),
          ),
      ),
    );
