import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
} from "effect/http-api";
import { TestClock } from "effect/testing";

import * as Site from "../site/Api.ts";
import { asRequest } from "../testing/request.ts";

class Api extends HttpApi.make("test")
  .add(
    HttpApiGroup.make("players").add(
      HttpApiEndpoint.get("get", "/player", {
        success: Schema.Struct({ xp: Schema.Finite }),
      }),
      HttpApiEndpoint.get("hang", "/hang", { success: Schema.String }),
    ),
  )
  .middleware(Site.Failures) {}

const Routes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(
    HttpApiBuilder.group(Api, "players", (handlers) =>
      handlers
        .handle("get", () => Effect.succeed({ xp: Number.NaN }))
        .handle("hang", () => Effect.never),
    ),
  ),
  Layer.provide([Site.Failures.layer, HttpServer.layerServices]),
);

const send = Effect.fnUntraced(function* (path: string) {
  const { handler } = HttpRouter.toWebHandler(Routes, { disableLogger: true });
  return yield* asRequest(
    Effect.gen(function* () {
      const context = yield* Effect.context<never>();
      const response = yield* Effect.promise(() =>
        handler(new Request(`https://test${path}`), context),
      );
      const body = yield* Effect.promise(() => response.json());
      return { status: response.status, body };
    }),
  );
});

const failed = {
  status: 500,
  body: {
    code: "UnexpectedError",
    message: "Something unexpected went wrong.",
  },
};

it.effect("our own invalid answer is an error with a reason in the log", () =>
  Effect.gen(function* () {
    const { answer, logged } = yield* send("/player");
    assert.deepStrictEqual(answer, failed);
    assert.include(JSON.stringify(logged), "xp");
  }),
);

it.effect("an answer that never comes is an error after a while", () =>
  Effect.gen(function* () {
    const sent = yield* Effect.forkChild(send("/hang"));
    // Starting the routes takes a few real promises.
    yield* TestClock.withLive(Effect.sleep("50 millis"));
    yield* TestClock.adjust("30 seconds");
    const { answer, logged } = yield* Fiber.join(sent);
    assert.deepStrictEqual(answer, failed);
    assert.include(JSON.stringify(logged), "No answer in 30 seconds");
  }),
);
