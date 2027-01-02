import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";

import { Models } from "../api/models.ts";
import { inTurn } from "../browser/in-turn.ts";
import { Footer } from "../layout/footer.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { PlayerNotFound } from "../layout/player-not-found.ts";
import { AppRoute, ProfileRoute } from "../routes.ts";
import { profileHead } from "./head.ts";
import { NameContested } from "./name-contested.ts";
import { PROFILE_END_ID } from "./profile-end.ts";
import {
  PROFILE_ID,
  ProfileSkeleton,
  ProfileView,
  ProfileViewEvents,
} from "./profile-view.ts";
import {
  GetHiscores,
  GetProfile,
  ListActivities,
  playerIn,
} from "./queries.ts";
import { SideRail } from "./side-rail/side-rail.ts";

const SideRailInTurn = inTurn(PROFILE_ID, SideRail);

const ProfileFailure = pageFailureFor(GetProfile);

export const ProfilePage = Html.component({
  name: "ProfilePage",
  props: Schema.Struct({ route: ProfileRoute }),
  model: Schema.Null,
  message: ProfileViewEvents,
  queries: {
    profile: {
      query: GetProfile,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(playerIn(props.route.params), (params) => ({ params })),
        ),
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
      if (Option.isNone(playerIn(params))) {
        return PlayerNotFound(h, { username });
      }
      const failure = AsyncResult.builder(h.queries.profile)
        .onErrorTag("AccountNotFound", () => PlayerNotFound(h, { username }))
        .onFailure((_, failure) => ProfileFailure(h, failure))
        .orNull();
      if (failure) return failure;

      const profile = AsyncResult.getOrElse(h.queries.profile, () => undefined);
      const panels = profile
        ? ProfileView(h, {
            props: { profile, search, isWholePage: true },
            onEmit: (event) => event,
          })
        : ProfileSkeleton(h);
      return h.div.children(
        // A grid, so the rail has its width before it has arrived.
        h.main
          .class(
            "relative grid min-h-screen grid-cols-[minmax(0,1fr)_4rem] overflow-x-clip",
          )
          .children(
            profile?.nameContested
              ? h.div
                  .class("flex w-full min-w-0 flex-col")
                  .children(NameContested(h, profile.username), panels)
              : panels,
            SideRailInTurn(h, {
              props: {
                username: profile?.username ?? username,
                accountTypeId: profile?.accountType.id,
              },
            }),
          ),
        // After the profile, not around it: Chrome stops waiting as soon as
        // the element opens.
        h.div.id(PROFILE_END_ID).attr("hidden", ""),
        Footer(h),
      );
    },
  })
  .pipe(
    Component.provide([GetHiscores.layer, ListActivities.layer, Models.layer]),
  );
