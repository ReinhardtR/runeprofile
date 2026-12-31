import type { Html } from "effect/ui/html";

import { formatRelativeTime } from "./dates.ts";

/**
 * Such as "3 hrs ago", and exactly when on hover. Takes a time in UTC, and
 * other words for it where those say more.
 */
export const TimeAgo = <M>(
  h: Html.H<M>,
  time: string,
  text = formatRelativeTime(time),
) =>
  h.time
    .class("whitespace-nowrap")
    .attr("title", `${time.slice(0, 19).replace("T", " ")} UTC`)
    .children(text);
