import { Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Competition } from "@runeprofile/contract/site/competitions";
import { boxClass } from "@runeprofile/ui/box";

import { nowIfKnown } from "../browser/now.ts";
import { MetricList } from "./metric-list.ts";
import { millisOf, momentText, spanText } from "./times.ts";

const Fact = <M, const C extends View.Children<M> | string>(
  h: Html.H<M>,
  label: string,
  content: C,
) =>
  h.div
    .key(label)
    .children(
      h.dt.class("text-xs text-muted-foreground").children(label),
      h.dd.class("mt-1 flex min-h-8 items-center").children(content),
    );

/** What there is to know about a competition before it starts. */
export const Countdown = Html.component({
  name: "Countdown",
  props: Schema.Struct({ competition: Competition }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { now: nowIfKnown },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { now = null } = h.reads;
    const { startsAt, endsAt, metrics } = h.props.competition;
    const left = now === null ? null : millisOf(startsAt) - now;
    const moment = (time: string) =>
      h.time
        .attr("datetime", time)
        .class("whitespace-nowrap")
        .children(momentText(time, now !== null));
    return h.dl
      .class(boxClass, "flex flex-wrap gap-x-12 gap-y-4")
      .children(
        Fact(h, left !== null && left <= 0 ? "It starts" : "Starts in", [
          h.span
            .class("text-page text-number tabular-nums")
            .children(
              left === null
                ? "\u00a0"
                : left <= 0
                  ? "any moment now"
                  : spanText(left),
            ),
        ]),
        Fact(h, "What counts", [MetricList(h, metrics)]),
        Fact(h, "When", [
          h.span.children(moment(startsAt), " – ", moment(endsAt)),
        ]),
      );
  },
});
