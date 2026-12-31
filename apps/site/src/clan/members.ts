import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Member } from "@runeprofile/contract/site/clans";

import { SearchIcon } from "../components/icons.ts";
import { Skeleton } from "../components/skeleton.ts";
import { NotLoaded, tryAgainFor } from "../components/try-again.ts";
import { MemberName } from "./member-name.ts";
import { GetClanMembers } from "./queries.ts";

const Rank = <M>(
  h: Html.H<M>,
  options: { readonly title: string; readonly members: ReadonlyArray<Member> },
) =>
  h.section
    .class("flex gap-x-6 gap-y-2 px-4 py-3 max-sm:flex-col sm:items-baseline")
    .children(
      h.h3
        .class("w-32 shrink-0 text-xs text-muted-foreground")
        .children(options.title),
      h.ul
        .class(
          "grid flex-1 grid-cols-2 gap-x-4 gap-y-2.5 md:grid-cols-4 lg:grid-cols-5",
        )
        .children(
          options.members.map((member) =>
            h.li
              .key(member.username)
              .class("flex min-w-0")
              .children(MemberName(h, member).class("text-lg leading-none")),
          ),
        ),
    );

const TryAgain = tryAgainFor(GetClanMembers);

const Message = UiSchema.TaggedEnum({ Typed: { search: Schema.String } });

/** Everyone in the clan at once, under their rank. */
export const Members = Html.component({
  name: "Members",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Struct({ search: Schema.String }),
  message: Message,
  queries: {
    clan: {
      query: GetClanMembers,
      args: ({ props }) => ({ params: { name: props.name } }),
    },
  },
}).make({
  init: () => ({ search: "" }),
  update: { Typed: (_, { search }) => ({ search }) },
  view: (h, { search }) =>
    AsyncResult.builder(h.queries.clan)
      .onSuccess(({ members }) => {
        const term = search.trim().toLowerCase();
        // Already sorted by rank, so the groups are too.
        const ranks = Map.groupBy(
          members.filter(({ username }) =>
            username.toLowerCase().includes(term),
          ),
          ({ clan }) => clan.title,
        );
        return h.div.children(
          h.label
            .class(
              "mb-4 flex h-9 items-center gap-x-2 rounded-md border px-3 text-muted-foreground focus-within:border-primary sm:max-w-xs",
            )
            .children(
              SearchIcon(h).class("size-4 shrink-0"),
              h.input
                .attrs({
                  placeholder: "Find a member",
                  "aria-label": "Find a member",
                })
                .prop("value", search)
                .on("input", ({ value }) => Message.Typed({ search: value }))
                .class(
                  "w-full bg-transparent text-sm text-foreground outline-none",
                ),
            ),
          h.div
            .class("divide-y divide-border/60 rounded-md border bg-card")
            .children(
              ranks.size === 0 &&
                h.p
                  .class("py-10 text-center text-sm text-muted-foreground")
                  .children("No member by that name."),
              [...ranks].map(([title, members]) =>
                Rank(h, { title, members }).key(title),
              ),
            ),
        );
      })
      .onFailure((_, { waiting }) =>
        NotLoaded(
          h,
          "Couldn't load the members.",
          TryAgain(h, { props: { isAsking: waiting } }),
        ),
      )
      .orElse(() => Skeleton(h).class("h-64 w-full")),
});
