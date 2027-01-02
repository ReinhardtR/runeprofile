import type { HtmlServer } from "effect/ui/html";

/** Stands in for `index.html`, which only Vite can fill in. */
export const document = ({ head, html }: HtmlServer.Rendered<unknown>) =>
  `<head>${head}</head><body>${html}</body>`;
