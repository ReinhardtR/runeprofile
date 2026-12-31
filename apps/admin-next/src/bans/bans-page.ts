import { Schema } from "effect";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "../components/loaded.ts";
import { AppRoute } from "../routes.ts";
import { BansTable, matches } from "./bans-table.ts";
import { ListBans, ListRefusedProfiles } from "./queries.ts";
import { RefusedTable } from "./refused-table.ts";

const Message = UiSchema.TaggedEnum({ UpdatedSearch: { q: Schema.String } });

export const BansPage = Html.component({
  name: "BansPage",
  props: Schema.Struct({ route: AppRoute.subset(["Bans"]) }),
  model: Schema.Null,
  message: Message,
  queries: {
    bans: { query: ListBans, args: () => ({}) },
    refused: { query: ListRefusedProfiles, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: {
    UpdatedSearch: ($, { q }) =>
      $.run(
        Router.patchSearch(AppRoute, $.props.route, { q }).pipe(Command.asNoop),
      ),
  },
  head: () => [Head.title("Bans")],
  view: (h) => {
    const { q } = h.props.route.search;
    return h.div.class("stack").children(
      h.section.class("stack").children(
        h.h1.class("title").children("Refused, not banned"),
        h.p
          .class("hint")
          .children(
            "New profiles with data the real game can't produce. They get their profile as soon as they sync normal data. If they keep trying for a week and the hiscores never knew the name, they are banned.",
          ),
        Loaded(h, h.queries.refused, (profiles) =>
          profiles.length === 0
            ? h.p.class("hint").children("Nobody right now.")
            : RefusedTable(h, profiles),
        ),
      ),
      h.section.class("stack").children(
        h.h2.class("title").children("Banned"),
        h.p
          .class("hint")
          .children(
            "The API refuses these accounts and their profile is off the site. Ban someone from the menu on the Accounts page.",
          ),
        h.input
          .class("input max-w-md")
          .attrs({
            type: "search",
            "aria-label": "Search bans",
            placeholder: "Name, reason or note",
          })
          .value(q)
          .on("input", ({ value }) => Message.UpdatedSearch({ q: value })),
        Loaded(h, h.queries.bans, (bans) => {
          const shown = bans.filter((ban) => matches(ban, q));
          return shown.length === 0
            ? h.p.class("hint").children("Nobody.")
            : BansTable(h, shown);
        }),
      ),
    );
  },
});
