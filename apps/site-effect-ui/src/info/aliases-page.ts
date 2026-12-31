import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";

import { CloseIcon, SearchIcon } from "../components/icons.ts";
import { TextInput } from "../components/text-input.ts";
import { Footer } from "../layout/footer.ts";
import { canonical } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { AppRoute } from "../routes.ts";
import { searchPages } from "./search-pages.ts";

const BADGE =
  "inline-flex items-center rounded-md border border-transparent px-2.5 py-0.5 text-xs font-semibold transition-colors";

const Page = <M>(
  h: Html.H<M>,
  options: {
    readonly name: string;
    readonly aliases: ReadonlyArray<string>;
    readonly query: string;
  },
) => {
  const { name, aliases, query } = options;
  const hasAliases = aliases.length > 0;
  return h.div
    .class(
      "overflow-hidden rounded-lg border border-border p-4",
      hasAliases && "bg-muted",
    )
    .children(
      h.div
        .class("flex items-center")
        .children(
          h.h3.class("font-medium").children(name),
          !hasAliases &&
            h.span
              .class("ml-2 text-xs text-muted-foreground")
              .children("(no aliases)"),
        ),
      hasAliases &&
        h.div.class("mt-2 flex flex-wrap gap-1.5").children(
          aliases.map((alias) =>
            h.div
              .key(alias)
              .class(
                BADGE,
                query && alias.toLowerCase().includes(query.toLowerCase())
                  ? "bg-primary text-primary-foreground shadow hover:bg-primary/80"
                  : "bg-secondary text-secondary-foreground hover:bg-secondary/80",
              )
              .children(alias),
          ),
        ),
    );
};

const Message = UiSchema.TaggedEnum({
  Typed: { query: Schema.String },
  Cleared: {},
});

export const AliasesPage = Html.component({
  name: "AliasesPage",
  model: Schema.Struct({ query: Schema.String }),
  message: Message,
}).make({
  init: () => ({ query: "" }),
  update: {
    Typed: (_, { query }) => ({ query }),
    Cleared: () => ({ query: "" }),
  },
  head: () => [canonical(AppRoute.Aliases.href())],
  view: (h, { query }) => {
    const tabs = searchPages(COLLECTION_LOG_TABS, query);
    const pages = tabs.flatMap((tab) => tab.pages);
    const withAliases = pages.filter(({ aliases }) => aliases?.length).length;
    return h.div.children(
      Header(h, {}),
      h.div.class("container mx-auto max-w-3xl px-4 py-8").children(
        h.div
          .class("mb-8 text-center")
          .children(
            h.h1
              .class(
                "mb-6 text-center text-4xl font-extrabold tracking-tight text-muted-foreground",
              )
              .children("Collection Log Aliases"),
          ),
        h.div
          .class("mb-8 rounded-lg bg-card p-6 text-card-foreground shadow-md")
          .children(
            h.div.class("relative mb-6").children(
              SearchIcon(h)
                .attrs({ width: "18", height: "18" })
                .class(
                  "absolute left-3 top-1/2 -translate-y-1/2 transform text-muted-foreground",
                ),
              TextInput(h)
                .attr("placeholder", "Search by page name or alias...")
                .prop("value", query)
                .on("input", ({ value }) => Message.Typed({ query: value }))
                .class("pl-10 pr-10"),
              query &&
                h.button
                  .attr("type", "button")
                  .on("click", Message.Cleared())
                  .class(
                    "absolute right-3 top-1/2 -translate-y-1/2 transform text-muted-foreground hover:text-foreground",
                  )
                  .children(CloseIcon(h).attrs({ width: "18", height: "18" })),
            ),
            h.div
              .class("mb-4 text-sm text-muted-foreground")
              .children(
                `Found ${pages.length} ${pages.length === 1 ? "page" : "pages"}`,
                withAliases > 0 && ` (${withAliases} with aliases)`,
              ),
            tabs.length === 0
              ? h.div
                  .class("py-12 text-center")
                  .children(
                    h.p
                      .class("text-muted-foreground")
                      .children("No results found"),
                  )
              : tabs.map((tab) =>
                  h.div
                    .key(tab.name)
                    .class("mb-8")
                    .children(
                      h.h2
                        .class("mb-4 text-xl font-semibold")
                        .children(tab.name),
                      h.div.class("space-y-3").children(
                        tab.pages.map(({ name, aliases }) =>
                          Page(h, {
                            name,
                            aliases: aliases ?? [],
                            query,
                          }).key(name),
                        ),
                      ),
                    ),
                ),
          ),
      ),
      Footer(h),
    );
  },
});
