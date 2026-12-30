import { Schema } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { queries } from "./api/queries.ts";
import { PageNotFound } from "./layout/PageNotFound.ts";
import { siteHead } from "./layout/head.ts";
import { AppRoute } from "./routes.ts";

const HomePage = Component.lazy("HomePage", () =>
  import("./home/HomePage.ts").then((module) => module.HomePage),
);
const ProfilePage = Component.lazy("ProfilePage", () =>
  import("./profile/ProfilePage.ts").then((module) => module.ProfilePage),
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
      AppRoute.match(route, {
        Home: () => HomePage(h, { key: "home" }),
        Profile: (route) =>
          ProfilePage(h, { key: AppRoute.printPath(route), props: { route } }),
        NotFound: () => PageNotFound(h),
      }),
  })
  .pipe(Component.provide(queries));
