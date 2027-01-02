import { Array, Order, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type {
  Member,
  MembersWithoutProfile,
} from "@runeprofile/contract/site/clans";
import { listClass } from "@runeprofile/ui/box";
import { SearchIcon } from "@runeprofile/ui/icons";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { SearchField } from "@runeprofile/ui/search-field";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { MemberName } from "./member-name.ts";
import { GetClanMembers, GetMembersWithoutProfile } from "./queries.ts";
import { PART, WithoutProfile } from "./without-profile.ts";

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
const TryOthersAgain = tryAgainFor(GetMembersWithoutProfile);
const NOBODY: MembersWithoutProfile = { takenAt: null, members: [] };

/** Within a rank who supports us comes first, and then they go by name. */
export const inOrder = Array.sortBy<ReadonlyArray<Member>>(
  Order.mapInput(Order.flip(Order.Number), ({ clan }: Member) => clan.rank),
  Order.mapInput(Order.Boolean, ({ perks }: Member) => perks === null),
  Order.mapInput(Order.String, ({ username }: Member) =>
    username.toLowerCase(),
  ),
);

const Message = UiSchema.TaggedEnum({
  Typed: { search: Schema.String },
  ClickedMore: {},
});

/** Everyone in the clan at once: under their rank, and then who has no profile. */
export const Members = Html.component({
  name: "Members",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Struct({
    search: Schema.String,
    /** How many without a profile are on the page. */
    limit: Schema.Int,
  }),
  message: Message,
  queries: {
    clan: {
      query: GetClanMembers,
      args: ({ props }) => ({ params: { name: props.name } }),
    },
    others: {
      query: GetMembersWithoutProfile,
      args: ({ props }) => ({ params: { name: props.name } }),
    },
  },
}).make({
  init: () => ({ search: "", limit: PART }),
  update: {
    Typed: (_, { search }) => ({ search, limit: PART }),
    ClickedMore: ($) => $.evolve({ limit: $.model.limit + PART }),
  },
  view: (h, { search, limit }) =>
    AsyncResult.builder(h.queries.clan)
      .onSuccess(({ members }) => {
        const term = search.trim().toLowerCase();
        const isFound = (name: string) => name.toLowerCase().includes(term);
        const { others } = h.queries;
        const roster = AsyncResult.getOrElse(others, () => NOBODY);
        const found = roster.members.filter(({ name }) => isFound(name));
        // Sorted by rank, so the groups are too.
        const ranks = Map.groupBy(
          inOrder(members).filter(({ username }) => isFound(username)),
          ({ clan }) => clan.title,
        );
        return h.div.children(
          SearchField(h, {
            label: "Find a member",
            value: search,
            onType: (value) => Message.Typed({ search: value }),
          }).class("mb-4"),
          (ranks.size > 0 || found.length === 0) &&
            h.div
              .key("members")
              .class(listClass)
              .children(
                ranks.size === 0 &&
                  Nothing(h, "No member by that name", { icon: SearchIcon }),
                [...ranks].map(([title, members]) =>
                  Rank(h, { title, members }).key(title),
                ),
              ),
          found.length > 0 &&
            WithoutProfile(h, {
              roster,
              found,
              limit,
              onMore: Message.ClickedMore(),
            }).key("others"),
          AsyncResult.isFailure(others) &&
            NotLoaded(
              h,
              "Couldn't load the members without a RuneProfile",
              TryOthersAgain(h, { props: { isAsking: others.waiting } }),
            )
              .class("mt-6")
              .key("failure"),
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
