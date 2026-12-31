import { Schema } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { queries } from "./api/queries.ts";
import { PageNotFound } from "./layout/page-not-found.ts";
import { siteHead } from "./layout/head.ts";
import { AppRoute } from "./routes.ts";
import { PlayerSearch } from "./search/player-search.ts";
import { SearchDialog } from "./search/search-dialog.ts";
import { settings } from "./settings/flags.ts";

const HomePage = Component.lazy("HomePage", () =>
  import("./home/home-page.ts").then((module) => module.HomePage),
);
const ProfilePage = Component.lazy("ProfilePage", () =>
  import("./profile/profile-page.ts").then((module) => module.ProfilePage),
);

const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } });

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
})
  .make({
    init: ($) => ({ route: $.props.route }),
    update: { ChangedRoute: (_, { route }) => ({ route }) },
    subscriptions: ({ model }) => [
      Router.subscription(AppRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route }),
      ),
      Router.prefetch(AppRoute, {
        Home: () => [Router.page(HomePage)],
        Profile: (route) => [Router.page(ProfilePage, { route })],
        NotFound: () => [],
      }),
    ],
    head: () => siteHead,
    view: (h, { route }) =>
      h.div.children(
        AppRoute.match(route, {
          Home: () => HomePage(h, { key: "home" }),
          Profile: (route) =>
            ProfilePage(h, {
              key: AppRoute.printPath(route),
              props: { route },
            }),
          NotFound: () => PageNotFound(h),
        }),
        SearchDialog(h, {}),
      ),
  })
  .pipe(Component.provide([PlayerSearch, queries, settings]));
