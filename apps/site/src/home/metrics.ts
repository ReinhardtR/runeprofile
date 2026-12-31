import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";
import type { Html } from "effect/ui/html";

import { withCommas } from "@runeprofile/ui/numbers";

import type { GetMetrics } from "./queries.ts";

export type MetricsResult = Query.Result<typeof GetMetrics>;

const Metric = <M>(
  h: Html.H<M>,
  options: { readonly name: string; readonly count: number | undefined },
) =>
  h.div
    .class("flex flex-col")
    .children(
      h.dt
        .class("text-xs font-semibold text-number-label")
        .children(options.name),
      h.dd
        .class("text-big text-number tabular-nums")
        .children(
          options.count === undefined ? "\u00a0" : withCommas(options.count),
        ),
    );

/** How much there is on the site. Keeps its space until it is known. */
export const Metrics = <M>(
  h: Html.H<M>,
  options: { readonly metrics: MetricsResult; readonly itemClass?: string },
) => {
  const metrics = Option.getOrUndefined(AsyncResult.value(options.metrics));
  const { itemClass } = options;
  return h.dl
    .class(
      "flex items-center gap-x-6 rounded-box bg-background/80 px-5 py-3",
      metrics ? "animate-appear" : "invisible",
    )
    .children(
      Metric(h, {
        name: "Profiles",
        count: metrics?.totalAccounts,
      }).class(itemClass && `${itemClass} w-28 sm:w-34`),
      h.div.class("h-10 w-px shrink-0 bg-border-strong"),
      Metric(h, {
        name: "Activities",
        count: metrics?.totalActivities,
      }).class(itemClass && `${itemClass} w-28 sm:w-40`),
    );
};
