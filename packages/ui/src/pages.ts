import type { Html } from "effect/ui/html";

import { buttonClass } from "./button.ts";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons.ts";

/** Nothing for one page. */
export const Pages = <M>(
  h: Html.H<M>,
  options: {
    readonly page: number;
    readonly perPage: number;
    readonly total: number;
    readonly hrefOf: (page: number) => string;
  },
) => {
  const { hrefOf, page, perPage, total } = options;
  const last = Math.ceil(total / perPage);
  const steps = [
    { label: "Previous page", to: page - 1, icon: ChevronLeftIcon },
    { label: "Next page", to: page + 1, icon: ChevronRightIcon },
  ];
  return (
    last > 1 &&
    h.nav
      .class("flex items-center gap-1")
      .attr("aria-label", "Pages")
      .children(
        steps.map(({ icon, label, to }) => {
          const isThere = to >= 1 && to <= last;
          return h.a
            .key(label)
            .class(
              buttonClass({ variant: "ghost", size: "icon" }),
              !isThere && "pointer-events-none opacity-50",
            )
            .attrs({
              href: isThere ? hrefOf(to) : undefined,
              "aria-label": label,
              "aria-disabled": isThere ? undefined : "true",
            })
            .children(icon(h).class("size-4"));
        }),
        h.span
          .class("px-2 text-muted-foreground")
          .children(`Page ${page} of ${last}`),
      )
  );
};
