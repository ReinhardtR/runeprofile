import type { Html } from "effect/ui/html";

import { buttonClass } from "./button.ts";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "./icons.ts";

/** Nothing for one page. */
export const Pages = <M>(
  h: Html.H<M>,
  options: {
    readonly page: number;
    readonly perPage: number;
    readonly total: number;
  } & (
    | { readonly hrefOf: (page: number) => string }
    /** For a list that isn't on top of its page, or following a link jumps there. */
    | { readonly onPick: (page: number) => M }
  ),
) => {
  const { page, perPage, total } = options;
  const last = Math.ceil(total / perPage);
  const isFirst = page <= 1;
  const isLast = page >= last;
  const steps = [
    { label: "First page", to: 1, icon: ChevronsLeftIcon, isOff: isFirst },
    {
      label: "Previous page",
      to: Math.min(page - 1, last),
      icon: ChevronLeftIcon,
      isOff: isFirst,
    },
    {
      label: "Next page",
      to: page + 1,
      icon: ChevronRightIcon,
      isOff: isLast,
    },
    { label: "Last page", to: last, icon: ChevronsRightIcon, isOff: isLast },
  ];
  const look = buttonClass({ variant: "ghost", size: "icon" });
  return (
    last > 1 &&
    h.nav
      .class("flex items-center gap-1")
      .attr("aria-label", "Pages")
      .children(
        steps.map(({ icon, isOff, label, to }) =>
          "onPick" in options
            ? h.button
                .key(label)
                .class(look)
                .attrs({ type: "button", "aria-label": label })
                .disabled(isOff)
                .on("click", options.onPick(to))
                .children(icon(h).class("size-4"))
            : h.a
                .key(label)
                .class(look, isOff && "pointer-events-none opacity-50")
                .attrs({
                  href: isOff ? undefined : options.hrefOf(to),
                  "aria-label": label,
                  "aria-disabled": isOff ? "true" : undefined,
                })
                .children(icon(h).class("size-4")),
        ),
        h.span
          .class("px-2 text-muted-foreground")
          .children(`Page ${page} of ${last}`),
      )
  );
};
