import snapshot from "#assets/pgn-profile-snapshot.json";
import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { Models } from "../api/models.ts";
import { ProfileView, ProfileViewEvents } from "../profile/profile-view.ts";
import { GetHiscores, ListActivities } from "../profile/queries.ts";
import { ProfileSearch } from "../profile/search.ts";

const profile = Schema.decodeUnknownSync(Profile)({
  ...snapshot,
  nameContested: false,
  perks: null,
  nonHiscoreKillCounts: [],
  personalBests: [],
  personalBestTables: [],
});

/** A profile to play with. What is picked in it stays out of the URL. */
export const ExampleProfile = Html.component({
  name: "ExampleProfile",
  model: ProfileSearch,
  message: ProfileViewEvents,
  restore: false,
})
  .make({
    init: () => ({}),
    update: ($, { change }) => $.evolve(change),
    view: (h, search) =>
      ProfileView(h, {
        props: { profile, search },
        onEmit: (event) => event,
      }),
  })
  .pipe(
    Component.provide([
      GetHiscores.layer,
      ListActivities.layer,
      GetItemAtlas.layer,
      Models.layer,
    ]),
  );
