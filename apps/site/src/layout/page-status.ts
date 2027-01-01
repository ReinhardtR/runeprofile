import type { Html } from "effect/ui/html";

const MARKER = "data-status";

/** Marks a page that has something else to say than "200 OK". */
export const markStatus = <M>(h: Html.H<M>, status: 404 | 500) =>
  h.div.attr(MARKER, `${status}`);

/** The status the server answers a page with. Only tags count, not names. */
export const statusOf = (html: string) =>
  Number(html.match(/<[^<>]* data-status="(\d+)"/)?.[1] ?? 200);
