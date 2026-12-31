import type { Html } from "effect/ui/html";

import { formatRelativeTime } from "./dates.ts";

/** Such as "3 hr ago", and exactly when on hover. Takes a time in UTC. */
export const TimeAgo = <M>(h: Html.H<M>, time: string) =>
  h.time
    .class("whitespace-nowrap")
    .attr("title", `${time.slice(0, 16).replace("T", " ")} UTC`)
    .children(formatRelativeTime(time));
