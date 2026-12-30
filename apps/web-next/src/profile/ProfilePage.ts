import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { GetProfile } from "../api/queries.ts";
import { ErrorPage } from "../layout/ErrorPage.ts";
import { Footer } from "../layout/Footer.ts";
import { PlayerNotFound } from "../layout/PlayerNotFound.ts";
import { ProfileRoute } from "../routes.ts";
import { profileHead } from "./head.ts";

const MAX_USERNAME_LENGTH = 12;

export const ProfilePage = Html.component({
  name: "ProfilePage",
  props: Schema.Struct({ route: ProfileRoute }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    profile: {
      query: GetProfile,
      args: ({ props }) => {
        const { username } = props.route.params;
        return username.length > MAX_USERNAME_LENGTH ? undefined : { username };
      },
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props, queries }) =>
    profileHead(
      AsyncResult.isSuccess(queries.profile)
        ? queries.profile.value.username
        : props.route.params.username,
    ),
  view: (h) => {
    const { username } = h.props.route.params;
    if (username.length > MAX_USERNAME_LENGTH) {
      return PlayerNotFound(h, { username });
    }
    return AsyncResult.builder(h.queries.profile)
      .onSuccess((profile) => h.div(h.p(profile.username), Footer(h)))
      .onErrorTag("AccountNotFound", () => PlayerNotFound(h, { username }))
      .onFailure(() => ErrorPage(h))
      .orElse(() => h.div.class("min-h-screen"));
  },
});
