import type { Html } from "effect/ui/html";

/** Tabs that are in the address, so they are links. */
export const TabLinks = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly tabs: ReadonlyArray<{
      readonly label: string;
      readonly href: string;
      readonly isOpen: boolean;
    }>;
  },
) =>
  h.nav
    .class("flex gap-6 border-b")
    .attr("aria-label", options.label)
    .children(
      options.tabs.map(({ href, isOpen, label }) =>
        h.a
          .key(label)
          .class(
            "-mb-px border-b-2 border-transparent pb-3 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground",
          )
          .attrs({ href, "aria-current": isOpen ? "page" : undefined })
          .children(label),
      ),
    );
