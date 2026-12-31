import type { Html } from "effect/ui/html";

export interface Detail {
  readonly label: string;
  readonly value: string;
}

/** Label and value lines for tooltips and popovers, separated by hairlines. */
export const DetailList = <M>(h: Html.H<M>, details: ReadonlyArray<Detail>) =>
  h.dl
    .class(
      "flex min-w-[180px] flex-col divide-y divide-border text-sm font-semibold",
    )
    .children(
      details.map(({ label, value }) =>
        h.div
          .key(label)
          .class("flex items-center justify-between gap-x-6 py-1")
          .children(
            h.dt.class("text-foreground").children(label),
            h.dd
              .class("text-secondary-foreground tabular-nums")
              .children(value),
          ),
      ),
    );
