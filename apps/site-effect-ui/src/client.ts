import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { AppRoute } from "./routes.ts";

const element = (id: string) =>
  Effect.fromNullishOr(document.getElementById(id));

const Main = Layer.effectDiscard(
  Effect.gen(function* () {
    const app = yield* element("app");
    const state = yield* element("state");
    const root = yield* HtmlHydrate.hydrateEffect(
      App,
      Router.props(AppRoute),
      app,
      JSON.parse(state.textContent),
    );
    yield* root.adopted;
    performance.mark("hydrated");
  }),
).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: AppRoute }),
    FetchHttpClient.layer,
    KeyValueStore.layerStorage(() => localStorage),
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
