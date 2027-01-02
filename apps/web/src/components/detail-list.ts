import type { Html } from "effect/ui/html";

export interface Detail {
  readonly label: string;
  /** Without one it's what the lines are about. */
  readonly value?: string;
}

/** Label and value lines for tooltips and popovers. */
export const DetailList = <M>(h: Html.H<M>, details: ReadonlyArray<Detail>) =>
  h.dl.class("flex min-w-[180px] flex-col text-sm").children(
    details.map(({ label, value }) =>
      h.div
        .key(label)
        .class("flex items-center justify-between gap-x-6 py-0.5")
        .children(
          h.dt
            .class(
              value === undefined
                ? "font-semibold"
                : "font-[450] text-muted-foreground",
            )
            .children(label),
          value !== undefined &&
            h.dd.class("font-semibold text-mark tabular-nums").children(value),
        ),
    ),
  );
