import type { Html } from "effect/ui/html";

import { GameIcon } from "@runeprofile/ui/game-icon";

import { metricIcon, shownMetrics } from "./metrics.ts";

const MOST_NAMES = 3;

/** Everything that counts. Only icons when it's a lot. */
export const MetricList = <M>(h: Html.H<M>, metrics: ReadonlyArray<string>) => {
  const shown = shownMetrics(metrics);
  const hasNames = shown.length <= MOST_NAMES;
  return h.ul
    .attr("aria-label", "What counts")
    .class("flex flex-wrap gap-y-1.5", hasNames ? "gap-x-4" : "gap-x-2")
    .children(
      shown.map((name) =>
        h.li
          .key(name)
          .attr("title", hasNames ? undefined : name)
          .class("flex items-center gap-x-1.5")
          .children(
            GameIcon(h, {
              src: metricIcon(name),
              alt: hasNames ? "" : name,
              size: 20,
            }),
            hasNames && name,
          ),
      ),
    );
};

/** In a row of a list: the first few, and how many more. */
export const MetricIcons = <M>(
  h: Html.H<M>,
  metrics: ReadonlyArray<string>,
  most: number,
) => {
  const shown = shownMetrics(metrics);
  const icons = shown.length > most ? shown.slice(0, most - 1) : shown;
  return h.ul
    .attr("aria-label", "What counts")
    .class("flex shrink-0 items-center gap-x-1.5 text-muted-foreground")
    .children(
      icons.map((name) =>
        h.li
          .key(name)
          .attr("title", name)
          .children(
            GameIcon(h, { src: metricIcon(name), alt: name, size: 20 }),
          ),
      ),
      icons.length < shown.length &&
        h.li
          .key("more")
          .attr("title", shown.slice(icons.length).join(", "))
          .class("text-xs")
          .children(`+${shown.length - icons.length}`),
    );
};
