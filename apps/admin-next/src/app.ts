import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { SearchIcon } from "@runeprofile/ui/icons";
import { Loading, Nothing } from "@runeprofile/ui/nothing";
import { ToastList } from "@runeprofile/ui/toast-list";

import { ApiKeysPage } from "./api-keys/api-keys-page.ts";
import { clients } from "./api/clients.ts";
import { ClanPage } from "./clans/clan-page.ts";
import { ArrowKeys } from "./components/arrow-keys.ts";
import { DoubleSearch } from "./duplicates/double-search.ts";
import { IconsPage } from "./icons/icons-page.ts";
import { TopBar } from "./layout/top-bar.ts";
import { PlayerPage } from "./player/player-page.ts";
import { PlayersPage } from "./players/players-page.ts";
import { AppRoute } from "./routes.ts";
import { SimulatorPage } from "./simulator/simulator-page.ts";
import { WaitingPage } from "./waiting/waiting-page.ts";

const ModelsPage = Component.lazy("ModelsPage", () =>
  import("./models/models-page.ts").then((module) => module.ModelsPage),
);

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  HandledItems: { key: Schema.String },
});

/** These have columns that go up to the edges. */
const FULL = ["Waiting", "Player"];

/** Another page starts from scratch. The same page with another tab doesn't. */
const pageKey = (route: AppRoute) =>
  AppRoute.match(route, {
    Player: ({ params }) => `player ${params.username}`,
    Clan: ({ params }) => `clan ${params.name}`,
    Waiting: ({ _tag }) => _tag,
    Players: ({ _tag }) => _tag,
    ApiKeys: ({ _tag }) => _tag,
    Icons: ({ _tag }) => _tag,
    Models: ({ _tag }) => _tag,
    DiscordPreview: ({ _tag }) => _tag,
    NotFound: ({ _tag }) => _tag,
  });

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    route: AppRoute,
    /** The lists of wrong items can still have these for a minute. */
    handledItems: Schema.Array(Schema.String),
  }),
  message: Message,
})
  .make({
    init: ($) => ({ route: $.props.route, handledItems: [] }),
    update: {
      ChangedRoute: ($, { route }) => $.evolve({ route }),
      HandledItems: ($, { key }) =>
        $.evolve({ handledItems: Array.append(key) }),
    },
    subscriptions: ({ model }) => [
      Router.subscription(AppRoute, model.route, (route) =>
        Message.ChangedRoute({ route }),
      ),
    ],
    head: () => [
      Head.titleTemplate((title) => `${title} · RuneProfile admin`),
      HtmlHead.lang("en"),
    ],
    view: (h, { handledItems, route }) => {
      const onEmit = {
        HandledItems: ({ key }: { readonly key: string }) =>
          Message.HandledItems({ key }),
      };
      return ToastList(h, {
        children: [
          TopBar(h, { key: "top-bar", props: { route, handledItems } }),
          h.main
            .key(pageKey(route))
            .class(!FULL.includes(route._tag) && "mx-auto max-w-page p-6")
            .onMount(ArrowKeys())
            .children(
              AppRoute.match(route, {
                Waiting: (route) =>
                  WaitingPage(h, { props: { route, handledItems }, onEmit }),
                Player: (route) =>
                  PlayerPage(h, { props: { route, handledItems }, onEmit }),
                Clan: (route) => ClanPage(h, { props: { route } }),
                Players: (route) => PlayersPage(h, { props: { route } }),
                ApiKeys: () => ApiKeysPage(h, {}),
                Icons: (route) => IconsPage(h, { props: { route } }),
                Models: () =>
                  ModelsPage(h, {
                    fallback: (result) =>
                      AsyncResult.isFailure(result)
                        ? Nothing(h, "The viewer didn't load", {
                            hint: "Reload the page.",
                          })
                        : Loading(h),
                  }),
                DiscordPreview: (route) =>
                  SimulatorPage(h, { props: { route } }),
                NotFound: () =>
                  Nothing(h, "This page doesn't exist", { icon: SearchIcon }),
              }),
            ),
        ],
      });
    },
  })
  .pipe(Component.provide([DoubleSearch, clients]));
