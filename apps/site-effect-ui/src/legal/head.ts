import { Head } from "effect/ui";
import { HtmlHead } from "effect/ui/html";

/** Nothing links to these pages, and search engines leave them out as well. */
export const legalHead = (page: {
  readonly title: string;
  readonly description: string;
}) => [
  Head.title(`${page.title} - RuneProfile`),
  HtmlHead.meta({ name: "description", content: page.description }),
  HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
];
