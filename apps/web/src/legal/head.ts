import { HtmlHead } from "effect/ui/html";

/** Nothing links to these pages, and search engines leave them out as well. */
export const legalHead = (description: string) => [
  HtmlHead.meta({ name: "description", content: description }),
  HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
];
