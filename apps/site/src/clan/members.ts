import { Array, Order, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Member } from "@runeprofile/contract/site/clans";
import { listClass } from "@runeprofile/ui/box";
import { SearchIcon } from "@runeprofile/ui/icons";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { SearchField } from "@runeprofile/ui/search-field";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { MemberName } from "./member-name.ts";
import { GetClanMembers } from "./queries.ts";

const Rank = <M>(
  h: Html.H<M>,
  options: { readonly title: string; readonly members: ReadonlyArray<Member> },
) =>
  h.section.class("flex gap-x-6 gap-y-2 px-4 py-3 max-sm:flex-col").children(
    h.h3
      .class("w-32 shrink-0 text-xs text-muted-foreground sm:leading-8.5")
      .children(options.title),
    h.ul
      // As many as fit beside each other with a name of twelve wide letters.
      .class(
        "grid flex-1 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-3 gap-y-2.5",
      )
      .children(
        options.members.map((member) =>
          h.li
            .key(member.username)
            .class("flex min-w-0")
            .children(
              MemberName(h, member, { hasFace: true }).class("text-game"),
            ),
        ),
      ),
  );

const TryAgain = tryAgainFor(GetClanMembers);

/** Within a rank who supports us comes first, and then they go by name. */
const inOrder = Array.sortBy<ReadonlyArray<Member>>(
  Order.mapInput(Order.flip(Order.Number), ({ clan }: Member) => clan.rank),
  Order.mapInput(Order.Boolean, ({ perks }: Member) => perks === null),
  Order.mapInput(Order.String, ({ username }: Member) =>
    username.toLowerCase(),
  ),
);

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
        // Sorted by rank, so the groups are too.
        const ranks = Map.groupBy(
          inOrder(members).filter(({ username }) =>
            username.toLowerCase().includes(term),
          ),
          ({ clan }) => clan.title,
        );
        return h.div.children(
          SearchField(h, {
            label: "Find a member",
            value: search,
            onType: (value) => Message.Typed({ search: value }),
          }).class("mb-4"),
          h.div.class(listClass).children(
            ranks.size === 0 &&
              Nothing(h, "No member by that name", { icon: SearchIcon }),
            [...ranks].map(([title, members]) =>
              Rank(h, { title, members }).key(title),
            ),
          ),
        );
      })
      .onFailure((_, { waiting }) =>
        NotLoaded(
          h,
          "Couldn't load the members",
          TryAgain(h, { props: { isAsking: waiting } }),
        ),
      )
      .orElse(() => Skeleton(h).class("h-64 w-full")),
});
