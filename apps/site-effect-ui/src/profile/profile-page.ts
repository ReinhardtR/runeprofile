import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { Models } from "../api/models.ts";
import { ErrorPage } from "../layout/error-page.ts";
import { Footer } from "../layout/footer.ts";
import { PlayerNotFound } from "../layout/player-not-found.ts";
import { AppRoute, ProfileRoute } from "../routes.ts";
import { profileHead } from "./head.ts";
import { PROFILE_END_ID } from "./profile-end.ts";
import { ProfileView, ProfileViewEvents } from "./profile-view.ts";
import { GetHiscores, GetProfile, ListActivities } from "./queries.ts";

const MAX_USERNAME_LENGTH = 12;

export const ProfilePage = Html.component({
  name: "ProfilePage",
  props: Schema.Struct({ route: ProfileRoute }),
  model: Schema.Null,
  message: ProfileViewEvents,
  queries: {
    profile: {
      query: GetProfile,
      args: ({ props }) => {
        const { username } = props.route.params;
        return username.length > MAX_USERNAME_LENGTH
          ? undefined
          : { params: { username } };
      },
      // Otherwise every tab the player opens saves the profile in history.
      restore: false,
    },
  },
})
  .make({
    init: () => null,
    update: ($, { change }) =>
      $.run(
        Router.patchSearch(AppRoute, $.props.route, change, {
          history: "push",
          scroll: false,
        }).pipe(Command.asNoop),
      ),
    head: ({ props, queries }) =>
      profileHead(
        AsyncResult.isSuccess(queries.profile)
          ? queries.profile.value.username
          : props.route.params.username,
      ),
    view: (h) => {
      const { params, search } = h.props.route;
      const { username } = params;
      if (username.length > MAX_USERNAME_LENGTH) {
        return PlayerNotFound(h, { username });
      }
      return AsyncResult.builder(h.queries.profile)
        .onSuccess((profile) =>
          h.div.children(
            ProfileView(h, {
              props: { profile, search },
              onEmit: (event) => event,
            }),
            // After the profile, not around it: Chrome stops waiting as soon as
            // the element opens.
            h.div.id(PROFILE_END_ID).attr("hidden", ""),
            Footer(h),
          ),
        )
        .onErrorTag("AccountNotFound", () => PlayerNotFound(h, { username }))
        .onFailure(() => ErrorPage(h))
        .orElse(() => h.div.class("min-h-screen"));
    },
  })
  .pipe(
    Component.provide([
      GetHiscores.layer,
      ListActivities.layer,
      GetItemAtlas.layer,
      Models.layer,
    ]),
  );
