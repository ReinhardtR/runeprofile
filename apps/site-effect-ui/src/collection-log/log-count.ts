import type { Html } from "effect/ui/html";

import { PanelCount } from "../components/panel.ts";
import { clogRankIcon } from "../components/sprites.ts";
import { type Progress, progressClass } from "./owned-items.ts";
import { clogRankAt } from "./ranks.ts";

/** How much of a log is done, for the title of its panel. */
export const LogCount = <M>(h: Html.H<M>, progress: Progress) =>
  PanelCount(h, {
    icon: clogRankIcon(clogRankAt(progress.obtained)),
    count: `${progress.obtained} / ${progress.total}`,
    class: progressClass(progress),
  });
