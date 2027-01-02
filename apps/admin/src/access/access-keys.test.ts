import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer, Ref } from "effect";
import {
  HttpClient,
  type HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { TestClock } from "effect/testing";

import { TEAM, newKeys } from "../testing/tokens.ts";
import { AccessKeys } from "./access-keys.ts";

type Answer = (
  request: HttpClientRequest.HttpClientRequest,
) => Effect.Effect<
  HttpClientResponse.HttpClientResponse,
  HttpClientError.HttpClientError
>;

const answerWith =
  (response: () => Response): Answer =>
  (request) =>
    Effect.sync(() => HttpClientResponse.fromWeb(request, response()));

/** Keys from a Cloudflare whose answer can change along the way. */
const setUp = Effect.fnUntraced(function* (...kids: ReadonlyArray<string>) {
  const keySet: { readonly keys: Array<unknown> } = { keys: [] };
  for (const kid of kids) keySet.keys.push((yield* newKeys(kid)).publicKey);
  const normal = answerWith(() => Response.json(keySet));
  const answer = yield* Ref.make(normal);
  const asked = yield* Ref.make<ReadonlyArray<string>>([]);
  const http = HttpClient.make((request) =>
    Effect.gen(function* () {
      yield* Ref.update(asked, (urls) => [...urls, request.url]);
      return yield* (yield* Ref.get(answer))(request);
    }),
  );
  const context = yield* Layer.build(
    AccessKeys.layerNoDeps.pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, http)),
    ),
  );
  const find = (kid: string) =>
    AccessKeys.use((keys) => keys.forTeam(TEAM)).pipe(
      Effect.flatMap((keys) => keys.resolve({ algorithm: "RS256", kid })),
      Effect.map((key) => key.kid),
      Effect.provide(context),
    );
  return { answer, asked, find, keySet, normal };
});

it.effect("asks the team's own address once in ten minutes", () =>
  Effect.gen(function* () {
    const { asked, find } = yield* setUp("one");
    yield* Effect.replicateEffect(find("one"), 20);
    assert.deepStrictEqual(yield* Ref.get(asked), [
      `https://${TEAM}/cdn-cgi/access/certs`,
    ]);
    yield* TestClock.adjust("10 minutes");
    assert.strictEqual(yield* find("one"), "one");
    assert.strictEqual((yield* Ref.get(asked)).length, 2);
  }),
);

it.effect("finds a new key at once, but asks at most twice a minute", () =>
  Effect.gen(function* () {
    const { asked, find, keySet } = yield* setUp("one");
    yield* find("one");
    yield* TestClock.adjust("31 seconds");
    keySet.keys.push((yield* newKeys("two")).publicKey);
    assert.strictEqual(yield* find("two"), "two");
    yield* Effect.replicateEffect(Effect.flip(find("three")), 20);
    assert.strictEqual((yield* Ref.get(asked)).length, 2);
  }),
);

for (const [name, broken] of Object.entries({
  "an error": answerWith(() => new Response(null, { status: 500 })),
  "a redirect": answerWith(() => new Response(null, { status: 302 })),
  "something else": answerWith(() => Response.json({ hello: "there" })),
  "a page": answerWith(() => new Response("<html>")),
  silence: () => Effect.never,
} satisfies Record<string, Answer>)) {
  it.effect(`refuses after ${name}, and recovers`, () =>
    Effect.gen(function* () {
      const { answer, find, normal } = yield* setUp("one");
      yield* Ref.set(answer, broken);
      const failure = yield* Effect.forkChild(Effect.flip(find("one")));
      yield* TestClock.adjust("5 seconds");
      assert.strictEqual(
        (yield* Fiber.join(failure))._tag,
        "AccessKeysUnavailable",
      );
      yield* Ref.set(answer, normal);
      assert.strictEqual(yield* find("one"), "one");
    }),
  );
}

it.effect("refuses an unknown key when Cloudflare can't be asked", () =>
  Effect.gen(function* () {
    const { answer, find } = yield* setUp("one");
    yield* find("one");
    yield* TestClock.adjust("31 seconds");
    yield* Ref.set(
      answer,
      answerWith(() => new Response(null, { status: 500 })),
    );
    assert.strictEqual((yield* Effect.flip(find("two")))._tag, "JoseError");
    assert.strictEqual(yield* find("one"), "one");
  }),
);

it.effect("doesn't leave others waiting for a request that ended", () =>
  Effect.gen(function* () {
    const { answer, find, normal } = yield* setUp("one");
    yield* Ref.set(answer, () => Effect.never);
    const ended = yield* Effect.forkChild(find("one"), {
      startImmediately: true,
    });
    yield* Ref.set(answer, normal);
    assert.strictEqual(yield* find("one"), "one");
    yield* Fiber.interrupt(ended);
    assert.strictEqual(yield* find("one"), "one");
  }),
);
