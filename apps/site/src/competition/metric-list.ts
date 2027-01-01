import type { Html } from "effect/ui/html";

import { GameIcon } from "@runeprofile/ui/game-icon";

import { metricIcon, shownMetrics } from "./metrics.ts";

/** Everything that counts, with its icon. */
export const MetricList = <M>(h: Html.H<M>, metrics: ReadonlyArray<string>) =>
  h.ul
    .attr("aria-label", "What counts")
    .class("flex flex-wrap gap-x-4 gap-y-1.5")
    .children(
      shownMetrics(metrics).map((name) =>
        h.li
          .key(name)
          .class("flex items-center gap-x-1.5")
          .children(
            GameIcon(h, { src: metricIcon(name), alt: "", size: 20 }),
            name,
          ),
      ),
    );
