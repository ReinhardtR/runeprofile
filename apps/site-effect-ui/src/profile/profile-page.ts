import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";

import { Models } from "../api/models.ts";
import { inTurn } from "../browser/in-turn.ts";
import { ErrorPage } from "../layout/error-page.ts";
import { Footer } from "../layout/footer.ts";
import { PlayerNotFound } from "../layout/player-not-found.ts";
import { AppRoute, ProfileRoute } from "../routes.ts";
import { profileHead } from "./head.ts";
import { NameContested } from "./name-contested.ts";
import { PROFILE_END_ID } from "./profile-end.ts";
import { PROFILE_ID, ProfileView, ProfileViewEvents } from "./profile-view.ts";
import {
  GetHiscores,
  GetProfile,
  ListActivities,
  isUsername,
} from "./queries.ts";
import { SideRail } from "./side-rail/side-rail.ts";

const SideRailInTurn = inTurn(PROFILE_ID, SideRail);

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
        return isUsername(username) ? { params: { username } } : undefined;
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
      if (!isUsername(username)) {
        return PlayerNotFound(h, { username });
      }
      return AsyncResult.builder(h.queries.profile)
        .onSuccess((profile) => {
          const panels = h.div
            .class("profile-scale flex w-full min-w-0")
            .children(
              ProfileView(h, {
                props: { profile, search },
                onEmit: (event) => event,
              }),
            );
          return h.div.children(
            // A grid, so the rail has its width before it has arrived.
            h.div
              .class(
                "relative grid min-h-screen grid-cols-[minmax(0,1fr)_4rem] overflow-x-clip",
              )
              .children(
                profile.nameContested
                  ? h.div
                      .class("flex w-full min-w-0 flex-col")
                      .children(NameContested(h, profile.username), panels)
                  : panels,
                SideRailInTurn(h, {
                  props: {
                    username: profile.username,
                    accountTypeId: profile.accountType.id,
                  },
                }),
              ),
            // After the profile, not around it: Chrome stops waiting as soon as
            // the element opens.
            h.div.id(PROFILE_END_ID).attr("hidden", ""),
            Footer(h),
          );
        })
        .onErrorTag("AccountNotFound", () => PlayerNotFound(h, { username }))
        .onFailure(() => ErrorPage(h))
        .orElse(() => h.div.class("min-h-screen"));
    },
  })
  .pipe(
    Component.provide([GetHiscores.layer, ListActivities.layer, Models.layer]),
  );
