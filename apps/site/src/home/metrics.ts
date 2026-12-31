import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";
import type { Html } from "effect/ui/html";

import { withCommas } from "../format/numbers.ts";
import type { GetMetrics } from "./queries.ts";

export type MetricsResult = Query.Result<typeof GetMetrics>;

const Metric = <M>(
  h: Html.H<M>,
  options: { readonly name: string; readonly count: number | undefined },
) =>
  h.div
    .class("flex flex-col gap-y-1")
    .children(
      h.p
        .class("text-3xl font-bold text-secondary-foreground solid-text-shadow")
        .children(
          options.count === undefined ? "\u00a0" : withCommas(options.count),
        ),
      h.p.class("font-bold text-primary").children(options.name),
    );

/** How much there is on the site. Keeps its space until it is known. */
export const Metrics = <M>(
  h: Html.H<M>,
  options: { readonly metrics: MetricsResult; readonly itemClass?: string },
) => {
  const metrics = Option.getOrUndefined(AsyncResult.value(options.metrics));
  const { itemClass } = options;
  return h.div
    .class(
      "flex items-center gap-x-6 rounded-3xl bg-background/80 px-6 py-3 transition-opacity duration-700",
      metrics ? "opacity-100 animate-in fade-in" : "invisible opacity-0",
    )
    .children(
      Metric(h, {
        name: "Profiles",
        count: metrics?.totalAccounts,
      }).class(itemClass && `${itemClass} w-34`),
      h.div.class("h-14 w-px shrink-0 bg-border"),
      Metric(h, {
        name: "Activities",
        count: metrics?.totalActivities,
      }).class(itemClass && `${itemClass} w-40`),
    );
};
