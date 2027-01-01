import type { Html } from "effect/ui/html";

import { Tag } from "./tag.ts";

/** Shared with tabs that are buttons. */
export const tabsClass =
  "-mb-px flex gap-6 overflow-x-auto border-b [scrollbar-width:none]";
export const tabClass =
  "flex h-control items-center gap-2 border-b-2 border-transparent font-semibold whitespace-nowrap text-muted-foreground -outline-offset-2 hover:text-foreground aria-selected:border-mark aria-selected:text-foreground aria-[current=page]:border-mark aria-[current=page]:text-foreground";
export const tabCountClass = "font-medium text-faint-foreground tabular-nums";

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
    .class(tabsClass)
    .attr("aria-label", options.label)
    .children(
      options.tabs.map(({ count, href, isOpen, label, todo }) =>
        h.a
          .key(label)
          .class(tabClass)
          .attrs({ href, "aria-current": isOpen ? "page" : undefined })
          .children(
            // The space is for who hears it.
            `${label} `,
            count !== undefined && h.span.class(tabCountClass).children(count),
            todo !== undefined && Tag(h, todo, "warning"),
          ),
      ),
    );
