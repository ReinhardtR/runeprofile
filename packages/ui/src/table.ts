import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** Scrolls by itself on a narrow screen, so that the page doesn't. */
export const Table = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly isLoading?: boolean | undefined; readonly children: C },
) =>
  h.div
    .class("overflow-x-auto aria-busy:opacity-60")
    .attr("aria-busy", `${options.isLoading === true}`)
    .children(
      h.table
        .class(
          "w-full border-collapse text-left [&_tbody_tr]:border-t [&_tbody_tr]:border-line [&_tbody_tr]:hover:bg-muted/60 [&_tbody_tr:has(input:checked)]:bg-picked/40 [&_tbody_tr:has(input:checked)]:hover:bg-picked/60 [&_td]:h-row [&_td]:px-3 [&_td]:py-2 [&_td]:align-middle [&_th]:h-8 [&_th]:px-3 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-faint-foreground",
        )
        .children(options.children),
    );

/** For the cell of a `Checkbox`. */
export const checkboxCellClass = "relative w-10";

/** Fills its cell, so that a click next to the small box counts too. */
export const Checkbox = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly isChecked: boolean;
    readonly onClick: (withShift: boolean) => M;
  },
) =>
  h.label
    .class("absolute inset-0 grid place-items-center select-none")
    .children(
      h.input
        .class("size-4 accent-mark")
        .attrs({ type: "checkbox", "aria-label": options.label })
        .checked(options.isChecked)
        .on("click", ({ shift }) => options.onClick(shift)),
    );
