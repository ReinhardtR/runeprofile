import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { UsersIcon } from "@runeprofile/ui/icons";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { formatNumber } from "@runeprofile/ui/numbers";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { inOrder } from "../clan/members.ts";
import { GetClanMembers, GetMembersWithoutProfile } from "../clan/queries.ts";
import { NoProfileNames } from "../clan/without-profile.ts";
import { MoreButton } from "../components/more-button.ts";
import { PlayerName } from "../supporter/player-name.ts";

const Message = UiSchema.TaggedEnum({ ClickedAll: {} });

const TryAgain = tryAgainFor(GetClanMembers, GetMembersWithoutProfile);

/** Of each kind, until someone asks for all. */
const FIRST = 12;

const clanOf = ({
  props,
}: {
  readonly props: { readonly clanName: string };
}) => ({
  params: { name: props.clanName },
});

/** Who takes part in a competition that still has to start. */
export const Participants = Html.component({
  name: "Participants",
  props: Schema.Struct({ clanName: Schema.String }),
  model: Schema.Struct({ isAll: Schema.Boolean }),
  message: Message,
  queries: {
    members: { query: GetClanMembers, args: clanOf },
    others: { query: GetMembersWithoutProfile, args: clanOf },
  },
}).make({
  init: () => ({ isAll: false }),
  update: { ClickedAll: () => ({ isAll: true }) },
  view: (h, { isAll }) => {
    const { clanName } = h.props;
    const { members, others } = h.queries;
    return h.section.class(boxClass, "flex flex-col gap-y-5").children(
      AsyncResult.builder(AsyncResult.all({ members, others }))
        .onSuccess(({ members: { members }, others: { members: others } }) => {
          const total = members.length + others.length;
          if (total === 0)
            return Nothing(h, `Nobody is in ${clanName} yet`, {
              icon: UsersIcon,
            });
          const shownMembers = isAll
            ? inOrder(members)
            : inOrder(members).slice(0, FIRST);
          const shownOthers = isAll ? others : others.slice(0, FIRST);
          return [
            h.div
              .key("title")
              .children(
                h.h2
                  .class("text-title")
                  .children(
                    `Everyone in ${clanName} takes part `,
                    h.span
                      .class("text-xs text-muted-foreground tabular-nums")
                      .children(formatNumber(total)),
                  ),
                h.p
                  .class("mt-1 text-xs text-muted-foreground")
                  .children(
                    "Nobody has to sign up. Who joins the clan before the end counts from then.",
                  ),
              ),
            members.length > 0 &&
              h.ul
                .key("members")
                .class(
                  "grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-3 gap-y-2.5",
                )
                .children(
                  shownMembers.map(({ username, accountType, perks }) =>
                    h.li
                      .key(username)
                      .class("flex min-w-0")
                      .children(
                        PlayerName(h, {
                          username,
                          accountType,
                          perks,
                          rank: { icon: null },
                          hasFace: true,
                        }).class("text-game"),
                      ),
                  ),
                ),
            others.length > 0 &&
              h.div
                .key("others")
                .class(members.length > 0 && "border-t border-line pt-4")
                .children(NoProfileNames(h, shownOthers, { hasRank: false })),
            shownMembers.length + shownOthers.length < total &&
              MoreButton(h, {
                onClick: Message.ClickedAll(),
                label: `Show all ${formatNumber(total)}`,
              }),
          ];
        })
        .onFailure((_, { waiting }) =>
          NotLoaded(
            h,
            "Couldn't load who takes part",
            TryAgain(h, { props: { isAsking: waiting } }),
          ),
        )
        .orElse(() => [
          Skeleton(h).key("title").class("h-10 w-72 max-w-full"),
          Skeleton(h).key("names").class("h-64"),
        ]),
    );
  },
});
