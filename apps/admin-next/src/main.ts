import {
  Context,
  Effect,
  Exit,
  Layer,
  Logger,
  Redacted,
  Scheduler,
  Scope,
} from "effect";
import { Digest } from "effect/crypto";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";

import { RequestDatabase } from "@runeprofile/database";

import { Login } from "./access/login.ts";
import { type Bindings, Env } from "./platform/env.ts";
import { Routes } from "./server/routes.ts";

const logs = Context.make(Logger.CurrentLoggers, new Set([Logger.consoleJson]));

interface Work {
  readonly waitUntil: (work: Promise<unknown>) => void;
}

/** As in apps/api-next: timers belong to one request on Workers. */
const scheduler = new Scheduler.MixedScheduler("sync");

/** The layers are made once. Only the database connection is new each time. */
export const make = (
  env: Bindings,
  { login = Login.layer, routes = Routes } = {},
) => {
  const { handler } = HttpRouter.toWebHandler(
    routes.pipe(
      Layer.provide(login),
      Layer.provide([
        Digest.layerWebCrypto,
        FetchHttpClient.layer,
        HttpServer.layerServices,
        Layer.succeed(Env, env),
        RequestDatabase.layer,
        Layer.succeed(Scheduler.Scheduler, scheduler),
      ]),
    ),
    { disableLogger: true },
  );

  const serve = Effect.fnUntraced(function* (request: Request) {
    const scope = yield* Scope.make();
    const database = yield* Scope.provide(
      RequestDatabase.forRequest(
        Redacted.make(env.HYPERDRIVE.connectionString),
      ),
      scope,
    );
    const response = yield* Effect.promise(() =>
      handler(request, Context.merge(database, logs)),
    );
    return { response, end: Scope.close(scope, Exit.void) };
  });

  return {
    fetch: async (request: Request, work: Work) => {
      const served = Effect.runPromise(serve(request), { scheduler });
      // From the start, or Cloudflare stops halfway when the tab is closed.
      work.waitUntil(
        served.then(({ end }) => Effect.runPromise(end, { scheduler })),
      );
      return (await served).response;
    },
  };
};

let app: ReturnType<typeof make> | undefined;

export default {
  fetch: (request: Request, env: Bindings, work: Work) => {
    app ??= make(env);
    return app.fetch(request, work);
  },
};

// `vite build` runs these in Node to prerender pages, even when there are none.
export const handler = () =>
  Promise.resolve(new Response(null, { status: 404 }));
export const dispose = () => Promise.resolve();
export const prerender = () => Promise.resolve([]);
