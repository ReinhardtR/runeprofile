import type { Html } from "effect/ui/html";

import { buttonClass } from "./button.ts";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "./icons.ts";

export const Pagination = <M>(
  h: Html.H<M>,
  options: {
    readonly page: number;
    readonly total: number;
    readonly onPick: (page: number) => M;
  },
) => {
  const { page, total, onPick } = options;
  const buttons = [
    { label: "First page", to: 1, icon: ChevronsLeftIcon },
    {
      label: "Previous page",
      to: Math.min(page - 1, total),
      icon: ChevronLeftIcon,
    },
    { label: "Next page", to: page + 1, icon: ChevronRightIcon },
    { label: "Last page", to: total, icon: ChevronsRightIcon },
  ];
  return h.nav
    .attr("aria-label", "pagination")
    .class("mx-auto flex w-full")
    .children(
      h.ul.class("flex flex-row items-center gap-1").children(
        h.li.children(
          h.span
            .class("select-none px-3 text-sm text-muted-foreground")
            .children(`Page ${page} of ${total}`),
        ),
        buttons.map(({ label, to, icon }, index) =>
          h.li.key(label).children(
            h.button
              .attrs({ type: "button", "aria-label": label })
              .disabled(index < 2 ? page === 1 : page >= total)
              .on("click", onPick(to))
              .class(buttonClass({ variant: "ghost", size: "icon" }))
              .children(icon(h).class("size-4")),
          ),
        ),
      ),
    );
};
