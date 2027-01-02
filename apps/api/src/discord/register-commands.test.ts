import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber, Redacted } from "effect";
import {
  HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { TestClock } from "effect/testing";
import { inspect } from "node:util";

import { registerCommands } from "./register-commands.ts";
import { WATCH } from "./watch-command.ts";

type Request = HttpClientRequest.HttpClientRequest;

const register = (
  answer: (
    request: Request,
  ) => Effect.Effect<Response, HttpClientError.HttpClientError>,
) =>
  registerCommands("a-bot", Redacted.make("a-token")).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.map(answer(request), (response) =>
          HttpClientResponse.fromWeb(request, response),
        ),
      ),
    ),
  );

it.effect("our commands replace the ones that Discord has", () =>
  Effect.gen(function* () {
    const requests: Array<Request> = [];
    yield* register((request) =>
      Effect.sync(() => {
        requests.push(request);
        return Response.json([]);
      }),
    );
    assert.lengthOf(requests, 1);
    const [request] = requests;
    assert(request !== undefined);
    assert.strictEqual(request.method, "PUT");
    assert.strictEqual(
      request.url,
      "https://discord.com/api/v10/applications/a-bot/commands",
    );
    assert.strictEqual(request.headers["authorization"], "Bot a-token");
    assert(request.body._tag === "Uint8Array");
    assert.strictEqual(request.body.contentType, "application/json");
    assert.strictEqual(
      new TextDecoder().decode(request.body.body),
      JSON.stringify([WATCH]),
    );
  }),
);

describe("when it fails", () => {
  it.effect("we see what Discord says", () =>
    Effect.gen(function* () {
      const body = '{"code":50035,"message":"Invalid Form Body"}';
      const error = yield* Effect.flip(
        register(() => Effect.succeed(new Response(body, { status: 400 }))),
      );
      assert.strictEqual(
        error.message,
        `Discord refused the commands (400): ${body}`,
      );
    }),
  );

  it.effect("the token stays out of what we see", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        register((request) =>
          Effect.fail(
            new HttpClientError.HttpClientError({
              reason: new HttpClientError.TransportError({ request }),
            }),
          ),
        ),
      );
      assert.notInclude(inspect(error, { depth: null }), "a-token");
    }),
  );

  it.effect("we don't wait forever", () =>
    Effect.gen(function* () {
      const registering = yield* Effect.forkChild(
        Effect.flip(register(() => Effect.never)),
      );
      yield* TestClock.adjust("30 seconds");
      assert.strictEqual((yield* Fiber.join(registering))._tag, "TimeoutError");
    }),
  );
});
