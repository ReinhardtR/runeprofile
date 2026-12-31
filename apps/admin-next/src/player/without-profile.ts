import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { UserIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";

import { BanRow } from "../bans/ban-row.ts";
import { ListBans, ListRefusedProfiles } from "../bans/queries.ts";
import { RefusedView } from "../bans/refused-view.ts";
import { Loaded } from "../components/loaded.ts";

/** A name that nobody has here, which can be why someone asks. */
export const WithoutProfile = Html.component({
  name: "WithoutProfile",
  props: Schema.Struct({ username: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    bans: { query: ListBans, args: () => ({}) },
    refused: { query: ListRefusedProfiles, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { username } = h.props;
    const { bans, refused } = h.queries;
    const isThem = (other: { readonly username: string }) =>
      other.username.toLowerCase() === username.toLowerCase();
    return h.div.class("mx-auto flex max-w-3xl flex-col gap-4.5 p-6").children(
      h.h1.class("text-heading").children(`${username} has no profile`),
      Loaded(h, AsyncResult.all({ bans, refused }), ({ bans, refused }) => {
        const banned = bans.filter(isThem);
        const turnedAway = refused.filter(isThem);
        return banned.length + turnedAway.length === 0
          ? Nothing(h, "They aren't banned or refused either", {
              icon: UserIcon,
              hint: "They never synced, have another name here, or their profile was deleted.",
            }).key("nothing")
          : h.div
              .key("why")
              .class("flex flex-col gap-4.5")
              .children(
                banned.length > 0 &&
                  h.ul.children(banned.map((ban) => BanRow(h, ban))),
                turnedAway.map((profile) =>
                  RefusedView(h, profile).key(profile.accountId),
                ),
              );
      }),
    );
  },
});
