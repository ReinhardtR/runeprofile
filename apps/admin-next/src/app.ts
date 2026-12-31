import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { AccountPage } from "./accounts/account-page.ts";
import { AccountsPage } from "./accounts/accounts-page.ts";
import { ApiKeysPage } from "./api-keys/api-keys-page.ts";
import { clients } from "./api/clients.ts";
import { BansPage } from "./bans/bans-page.ts";
import { ClanPagesPage } from "./clan-pages/clan-pages-page.ts";
import { ToastList } from "./components/toast-list.ts";
import { DiscrepanciesPage } from "./discrepancies/discrepancies-page.ts";
import { DuplicatesPage } from "./duplicates/duplicates-page.ts";
import { HomePage } from "./home/home-page.ts";
import { IconsPage } from "./icons/icons-page.ts";
import { Sidebar } from "./layout/sidebar.ts";
import { NamesPage } from "./names/names-page.ts";
import { AppRoute } from "./routes.ts";
import { SimulatorPage } from "./simulator/simulator-page.ts";

const ModelsPage = Component.lazy("ModelsPage", () =>
  import("./models/models-page.ts").then((module) => module.ModelsPage),
);

const Message = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } });

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: Message,
})
  .make({
    init: ($) => ({ route: $.props.route }),
    update: { ChangedRoute: (_, { route }) => ({ route }) },
    subscriptions: ({ model }) => [
      Router.subscription(AppRoute, model.route, (route) =>
        Message.ChangedRoute({ route }),
      ),
    ],
    head: () => [
      Head.titleTemplate((title) => `${title} · RuneProfile admin`),
      HtmlHead.lang("en"),
    ],
    view: (h, { route }) =>
      ToastList(h, {
        children: [
          h.div.class("layout").children(
            Sidebar(h, route._tag),
            h.main.class("page").children(
              AppRoute.match(route, {
                Home: () => HomePage(h, { key: "home" }),
                Accounts: (route) =>
                  AccountsPage(h, { key: "accounts", props: { route } }),
                Activities: (route) =>
                  AccountPage(h, {
                    key: route.params.username,
                    props: { route },
                  }),
                Items: (route) =>
                  AccountPage(h, {
                    key: route.params.username,
                    props: { route },
                  }),
                Bans: (route) => BansPage(h, { key: "bans", props: { route } }),
                PendingNames: () => NamesPage(h, { key: "names" }),
                ClanPages: () => ClanPagesPage(h, { key: "clan-pages" }),
                ApiKeys: () => ApiKeysPage(h, { key: "api-keys" }),
                Duplicates: () => DuplicatesPage(h, { key: "duplicates" }),
                Discrepancies: () =>
                  DiscrepanciesPage(h, { key: "discrepancies" }),
                Models: (route) =>
                  ModelsPage(h, {
                    key: "models",
                    props: { route },
                    fallback: (result) =>
                      h.p
                        .class("hint")
                        .children(
                          AsyncResult.isFailure(result)
                            ? "The viewer didn't load. Reload the page."
                            : "Loading…",
                        ),
                  }),
                Icons: (route) =>
                  IconsPage(h, { key: "icons", props: { route } }),
                Simulator: () => SimulatorPage(h, { key: "simulator" }),
                NotFound: () =>
                  h.h1
                    .key("not-found")
                    .class("title")
                    .children("This page doesn't exist"),
              }),
            ),
          ),
        ],
      }),
  })
  .pipe(Component.provide(clients));
