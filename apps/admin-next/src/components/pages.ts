import type { Html } from "effect/ui/html";

export const Pages = <M>(
  h: Html.H<M>,
  options: {
    readonly page: number;
    readonly perPage: number;
    readonly total: number;
    readonly hrefOf: (page: number) => string;
  },
) => {
  const { hrefOf, page, perPage, total } = options;
  const last = Math.max(1, Math.ceil(total / perPage));
  return h.nav
    .class("row")
    .attr("aria-label", "Pages")
    .children(
      page > 1 &&
        h.a
          .class("link")
          .attr("href", hrefOf(page - 1))
          .children("Previous"),
      h.span.class("hint").children(`Page ${page} of ${last}`),
      page < last &&
        h.a
          .class("link")
          .attr("href", hrefOf(page + 1))
          .children("Next"),
    );
};
