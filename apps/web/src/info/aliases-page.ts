import { Schema } from "effect";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";
import { listClass } from "@runeprofile/ui/box";
import { SearchIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { plural } from "@runeprofile/ui/numbers";
import { SearchField } from "@runeprofile/ui/search-field";
import { Tag } from "@runeprofile/ui/tag";

import { containerClass } from "../layout/container.ts";
import { Footer } from "../layout/footer.ts";
import { canonical } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { AppRoute } from "../routes.ts";
import { searchPages } from "./search-pages.ts";

const Page = <M>(
  h: Html.H<M>,
  options: {
    readonly name: string;
    readonly aliases: ReadonlyArray<string>;
    readonly query: string;
  },
) => {
  const { name, aliases } = options;
  const query = options.query.toLowerCase();
  return h.div
    .class(
      "flex min-h-row flex-col justify-center gap-x-6 gap-y-2 px-4 py-2.5 md:flex-row md:items-center md:justify-start",
    )
    .children(
      h.h3.class("w-64 shrink-0 font-medium").children(name),
      aliases.length === 0
        ? h.span.class("text-faint-foreground").children("(no aliases)")
        : h.ul
            .class("flex flex-wrap gap-1.5")
            .children(
              aliases.map((alias) =>
                h.li
                  .key(alias)
                  .children(
                    Tag(
                      h,
                      alias,
                      query !== "" && alias.toLowerCase().includes(query)
                        ? "mark"
                        : "plain",
                    ),
                  ),
              ),
            ),
    );
};

const Message = UiSchema.TaggedEnum({ Typed: { query: Schema.String } });

export const AliasesPage = Html.component({
  name: "AliasesPage",
  model: Schema.Struct({ query: Schema.String }),
  message: Message,
}).make({
  init: () => ({ query: "" }),
  update: (_, { query }) => ({ query }),
  head: () => [
    Head.title("Collection Log Aliases | RuneProfile"),
    canonical(AppRoute.Aliases.href()),
  ],
  view: (h, { query }) => {
    const tabs = searchPages(COLLECTION_LOG_TABS, query);
    const pages = tabs.flatMap((tab) => tab.pages);
    const withAliases = pages.filter(({ aliases }) => aliases?.length).length;
    return h.div.children(
      Header(h, {}),
      h.main.class(containerClass, "min-h-svh pt-6 pb-16").children(
        h.h1
          .class("mb-5 text-page text-mark")
          .children("Collection Log Aliases"),
        SearchField(h, {
          label: "Search by page name or alias...",
          value: query,
          onType: (query) => Message.Typed({ query }),
        }),
        h.p
          .class("mt-3 text-muted-foreground")
          .children(
            `Found ${plural(pages.length, "page")}`,
            withAliases > 0 && ` (${withAliases} with aliases)`,
          ),
        tabs.length === 0 &&
          Nothing(h, "No results found", { icon: SearchIcon }),
        tabs.map((tab) =>
          h.section
            .key(tab.name)
            .class("mt-8")
            .children(
              h.h2.class("mb-3 text-heading").children(tab.name),
              h.div
                .class(listClass)
                .children(
                  tab.pages.map(({ name, aliases }) =>
                    Page(h, { name, aliases: aliases ?? [], query }).key(name),
                  ),
                ),
            ),
        ),
      ),
      Footer(h),
    );
  },
});
