import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "../components/loaded.ts";
import { ListClanPages } from "./queries.ts";
import { SentPageCard } from "./sent-page-card.ts";

export const ClanPagesPage = Html.component({
  name: "ClanPagesPage",
  model: Schema.Null,
  message: Schema.Never,
  queries: { pages: { query: ListClanPages, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: () => [Head.title("Clan pages")],
  view: (h) =>
    h.section.class("stack").children(
      h.h1.class("title").children("Clan pages"),
      h.p
        .class("hint")
        .children(
          "What clan supporters put on their clan's page. A clan is approved once. Later changes show right away, until you block it.",
        ),
      Loaded(h, h.queries.pages, (pages) => {
        const waiting = pages.filter(({ status }) => status === "pending");
        return h.div
          .class("stack")
          .children(
            h.strong(`${waiting.length} waiting`),
            pages.length === 0
              ? h.p.class("hint").children("Nothing sent in yet.")
              : pages.map((page) => SentPageCard(h, page)),
          );
      }),
    ),
});
