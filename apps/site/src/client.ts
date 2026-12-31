import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { browserStore } from "./browser/storage.ts";
import { ErrorPage } from "./layout/error-page.ts";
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
    const root = yield* HtmlHydrate.hydrateEffect(
      App,
      Router.props(AppRoute),
      app,
      JSON.parse(state.textContent),
      { fallback: (_, h) => ErrorPage(h) },
    );
    // Parts of the front page wait until someone scrolls to them.
    yield* root.adopted.pipe(Effect.timeoutOption("3 seconds"));
    // Only when nothing else has to run.
    yield* Effect.yieldNowWith(1);
    yield* Effect.tryPromise(preloadSearch).pipe(Effect.ignore());
  }),
).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: AppRoute }),
    FetchHttpClient.layer,
    browserStore,
  ]),
);

// In a task of its own: the code itself keeps a slow phone busy long enough.
Effect.yieldNow.pipe(Effect.andThen(Layer.launch(Main)), Effect.runFork);
