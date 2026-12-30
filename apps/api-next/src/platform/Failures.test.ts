import { assert, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
} from "effect/http-api";

import * as Site from "../site/Api.ts";
import { asRequest } from "../testing/request.ts";

class Api extends HttpApi.make("test")
  .add(
    HttpApiGroup.make("players").add(
      HttpApiEndpoint.get("get", "/player", {
        success: Schema.Struct({ xp: Schema.Finite }),
      }),
    ),
  )
  .middleware(Site.Failures) {}

const Routes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(
    HttpApiBuilder.group(Api, "players", (handlers) =>
      handlers.handle("get", () => Effect.succeed({ xp: Number.NaN })),
    ),
  ),
  Layer.provide([Site.Failures.layer, HttpServer.layerServices]),
);

it.effect("our own invalid answer is an error with a reason in the log", () =>
  Effect.gen(function* () {
    const { handler } = HttpRouter.toWebHandler(Routes, {
      disableLogger: true,
    });
    const { answer, logged } = yield* asRequest(
      Effect.gen(function* () {
        const context = yield* Effect.context<never>();
        const response = yield* Effect.promise(() =>
          handler(new Request("https://test/player"), context),
        );
        const body = yield* Effect.promise(() => response.json());
        return { status: response.status, body };
      }),
    );
    assert.deepStrictEqual(answer, {
      status: 500,
      body: {
        code: "UnexpectedError",
        message: "Something unexpected went wrong.",
      },
    });
    assert.include(JSON.stringify(logged), "xp");
  }),
);
