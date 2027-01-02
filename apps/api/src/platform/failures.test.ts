import { assert, it } from "@effect/vitest";
import { Duration, Effect, Fiber, Layer, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
} from "effect/http-api";
import { TestClock } from "effect/testing";

import { TimeLimit } from "@runeprofile/contract/time-limit";

import * as Site from "../site/api.ts";
import { asRequest } from "../testing/request.ts";
import { OnSaving } from "./transactions.ts";

class Api extends HttpApi.make("test")
  .add(
    HttpApiGroup.make("players").add(
      HttpApiEndpoint.get("get", "/player", {
        success: Schema.Struct({ xp: Schema.Finite }),
      }),
      HttpApiEndpoint.get("hang", "/hang", { success: Schema.String }),
      HttpApiEndpoint.get("save", "/save", { success: Schema.String }),
      HttpApiEndpoint.get("upload", "/upload", {
        success: Schema.String,
      }).annotate(TimeLimit, Duration.minutes(2)),
      HttpApiEndpoint.get("stop", "/stop", { success: Schema.String }),
      HttpApiEndpoint.get("account", "/accounts/:id/items/:item", {
        params: { id: Schema.String, item: Schema.String },
        success: Schema.String,
      }),
    ),
  )
  .middleware(Site.Failures) {}

const Routes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(
    HttpApiBuilder.group(Api, "players", (handlers) =>
      handlers
        .handle("get", () => Effect.succeed({ xp: Number.NaN }))
        .handle("hang", () => Effect.never)
        .handle("save", () =>
          Effect.andThen(Effect.flatten(OnSaving), Effect.never),
        )
        .handle("upload", () => Effect.as(Effect.sleep("1 minute"), "saved"))
        .handle("stop", () => Effect.interrupt)
        .handle("account", ({ params }) => Effect.succeed(params.item)),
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
    assert.include(JSON.stringify(logged), "No answer in 30s");
  }),
);

it.effect("the plugin can tell when something was saved, maybe", () =>
  Effect.gen(function* () {
    const sent = yield* Effect.forkChild(send("/save"));
    yield* TestClock.withLive(Effect.sleep("50 millis"));
    yield* TestClock.adjust("30 seconds");
    const { answer } = yield* Fiber.join(sent);
    assert.deepStrictEqual(answer, {
      status: 500,
      body: { message: "Something unexpected went wrong." },
    });
  }),
);

it.effect("an endpoint can have more time", () =>
  Effect.gen(function* () {
    const sent = yield* Effect.forkChild(send("/upload"));
    yield* TestClock.withLive(Effect.sleep("50 millis"));
    yield* TestClock.adjust("1 minute");
    const { answer } = yield* Fiber.join(sent);
    assert.deepStrictEqual(answer, { status: 200, body: "saved" });
  }),
);

it.effect("work that was stopped is an error like any other", () =>
  Effect.gen(function* () {
    const { answer } = yield* send("/stop");
    assert.deepStrictEqual(answer, failed);
  }),
);

it.effect("what someone logs in with isn't in the log", () =>
  Effect.gen(function* () {
    const { answer, logged } = yield* send("/accounts/a-secret/items/42");
    assert.strictEqual(answer.body, "42");
    assert.propertyVal(logged, "path", "/accounts/:id/items/42");
  }),
);
