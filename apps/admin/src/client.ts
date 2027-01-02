import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { AppRoute } from "./routes.ts";

const element = (id: string) =>
  Effect.fromNullishOr(document.getElementById(id));

const Main = Layer.unwrap(
  Effect.gen(function* () {
    const state = JSON.parse((yield* element("state")).textContent);
    return HtmlHydrate.hydrate(
      App,
      Router.props(AppRoute),
      yield* element("app"),
      state,
    );
  }),
).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: AppRoute }),
    FetchHttpClient.layer,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
