import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { nextTurn } from "./browser/in-turn.ts";
import { AppRoute } from "./routes.ts";
import { preloadSearch } from "./search/search-launcher.ts";

const element = (id: string) =>
  Effect.fromNullishOr(document.getElementById(id));

const Main = Layer.effectDiscard(
  Effect.gen(function* () {
    // Starting the code took long enough on a slow phone.
    yield* Effect.yieldNow;
    const app = yield* element("app");
    const state = yield* element("state");
    yield* HtmlHydrate.hydrateEffect(
      App,
      Router.props(AppRoute),
      app,
      JSON.parse(state.textContent),
    );
    // After the parts of the page that take their turn. Not after all of them,
    // as some wait until someone scrolls there.
    yield* Effect.promise(nextTurn);
    performance.mark("hydrated");
    yield* Effect.tryPromise(preloadSearch).pipe(Effect.ignore());
  }),
).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: AppRoute }),
    FetchHttpClient.layer,
    KeyValueStore.layerStorage(() => localStorage),
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
