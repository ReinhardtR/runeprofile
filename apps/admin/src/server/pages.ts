import { Effect, Layer } from "effect";
import { HttpClient } from "effect/http";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";

/** Pages hold no data. What is in them comes from the API, once they are open. */
const noRequests = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make(({ url }) => Effect.die(`A page asked for ${url}`)),
);

export const Pages = layerHttp(App, {
  routes: AppRoute,
  document,
}).pipe(Layer.provide(noRequests));
