import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { ExternalIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { Table } from "@runeprofile/ui/table";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { ClanRunView } from "../clan-owners/clan-run-view.ts";
import { FindClanRun } from "../clan-owners/queries.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { SentPageBox } from "../clan-pages/sent-page-view.ts";
import { Loaded } from "../components/loaded.ts";
import { outside } from "../components/outside.ts";
import { Person } from "../components/person.ts";
import { Section } from "../components/section.ts";
import { AppRoute } from "../routes.ts";
import { ListMembers } from "./queries.ts";

/** Who runs a clan and is in it, and what they put on its page. */
export const ClanPage = Html.component({
  name: "ClanPage",
  props: Schema.Struct({ route: AppRoute.subset(["Clan"]) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    members: {
      query: ListMembers,
      args: ({ props }) => ({ payload: props.route.params }),
    },
    run: {
      query: FindClanRun,
      args: ({ props }) => ({ payload: props.route.params }),
    },
    pages: { query: ListClanPages, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(props.route.params.name)],
  view: (h) => {
    const { name } = h.props.route.params;
    const { members, pages, run } = h.queries;
    const isThis = (page: { readonly clanName: string }) =>
      page.clanName.toLowerCase() === name.toLowerCase();
    return Section(h, {
      title: name,
      count: AsyncResult.isSuccess(members) ? members.value.length : null,
      hint: "The members that have a profile, highest rank first.",
      actions: [
        h.a
          .class(buttonClass({ variant: "ghost" }), "-mr-4")
          .attrs({
            href: `https://runeprofile.com/clan/${encodeURIComponent(name)}`,
            ...outside,
          })
          .children(ExternalIcon(h).class("size-4"), "On the site"),
      ],
      children: [
        Loaded(h, AsyncResult.all({ members, pages, run }), (all) => {
          const { members, pages, run } = all;
          const sent = pages.filter(isThis);
          return h.div
            .key("clan")
            .class("flex flex-col gap-6")
            .children(
              h.div
                .key("run")
                .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-2")
                .children(
                  ClanRunView(h, run),
                  sent.map((page) => SentPageBox(h, page)),
                ),
              members.length === 0
                ? Nothing(h, "Nobody here has a profile").key("nobody")
                : Table(h, {
                    children: [
                      h.thead(
                        h.tr(h.th("Player"), h.th("Rank"), h.th("Synced")),
                      ),
                      h.tbody(
                        members.map((member) =>
                          h.tr
                            .key(member.username)
                            .attr("data-row", "")
                            .children(
                              h.td(Person(h, member)),
                              h.td(member.clanTitle ?? ""),
                              h.td
                                .class("text-muted-foreground")
                                .children(TimeAgo(h, member.updatedAt)),
                            ),
                        ),
                      ),
                    ],
                  }).key("members"),
            );
        }),
      ],
    });
  },
});
