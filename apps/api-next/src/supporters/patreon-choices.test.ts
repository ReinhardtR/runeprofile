import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Schema } from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { TestClock } from "effect/testing";

import { tagOf } from "../testing/tag-of.ts";
import { PatreonChoices } from "./patreon-choices.ts";

const SESSION = "a".repeat(64);
const SECRET = { PATREON_CLIENT_SECRET: "secret" };

const choicesWith = (settings: Readonly<Record<string, string>>) =>
  PatreonChoices.layer.pipe(
    Layer.provide([
      Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
      ConfigProvider.layer(ConfigProvider.fromUnknown(settings)),
    ]),
  );

describe("the choice which profile a Patreon leaves", () => {
  it.effect("is for one session, for 15 minutes", () =>
    Effect.gen(function* () {
      const patreonChoices = yield* PatreonChoices;
      const choice = yield* patreonChoices.allow({
        userId: "u1",
        sessionHash: SESSION,
      });
      yield* TestClock.adjust("14 minutes");
      assert.strictEqual(yield* patreonChoices.read(choice, SESSION), "u1");
      const other = "b".repeat(64);
      for (const [text, session] of [
        [choice, other],
        ["", SESSION],
        [".", SESSION],
        [choice.replace("u1", "u2"), SESSION],
        [choice.replace(SESSION, other), other],
        [choice.slice(0, -4), SESSION],
        [choice.slice(0, choice.lastIndexOf(".")), SESSION],
      ] as const) {
        assert.strictEqual(
          yield* tagOf(patreonChoices.read(text, session)),
          "PatreonStateMismatch",
        );
      }
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(
        yield* tagOf(patreonChoices.read(choice, SESSION)),
        "PatreonStateMismatch",
      );
    }).pipe(Effect.provide(choicesWith(SECRET))),
  );

  it.effect.prop(
    "comes back as it was",
    { userId: Schema.String.check(Schema.isPattern(/^\w{1,20}$/)) },
    ({ userId }) =>
      Effect.gen(function* () {
        const patreonChoices = yield* PatreonChoices;
        const choice = yield* patreonChoices.allow({
          userId,
          sessionHash: SESSION,
        });
        assert.strictEqual(yield* patreonChoices.read(choice, SESSION), userId);
      }).pipe(Effect.provide(choicesWith(SECRET))),
    { arbitrary: { runs: 20 } },
  );

  it.effect("can't be made or read without our secret", () =>
    Effect.gen(function* () {
      const patreonChoices = yield* PatreonChoices;
      const mine = { userId: "u1", sessionHash: SESSION };
      assert.strictEqual(
        yield* tagOf(patreonChoices.allow(mine)),
        "PatreonError",
      );
      assert.strictEqual(
        yield* tagOf(patreonChoices.read("", SESSION)),
        "PatreonError",
      );
    }).pipe(Effect.provide(choicesWith({}))),
  );
});
