import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Schema } from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { TestClock } from "effect/testing";

import { tagOf } from "../testing/tag-of.ts";
import { ReplaceTokens } from "./replace-tokens.ts";

const SESSION = "a".repeat(64);
const SECRET = { PATREON_CLIENT_SECRET: "secret" };

const withSettings = (settings: Readonly<Record<string, string>>) =>
  ReplaceTokens.layer.pipe(
    Layer.provide([
      Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
      ConfigProvider.layer(ConfigProvider.fromUnknown(settings)),
    ]),
  );

describe("the token to replace a profile", () => {
  it.effect("is for one session, for 15 minutes", () =>
    Effect.gen(function* () {
      const replaceTokens = yield* ReplaceTokens;
      const token = yield* replaceTokens.create({
        userId: "u1",
        sessionHash: SESSION,
      });
      yield* TestClock.adjust("14 minutes");
      assert.strictEqual(yield* replaceTokens.read(token, SESSION), "u1");
      const other = "b".repeat(64);
      for (const [text, session] of [
        [token, other],
        ["", SESSION],
        [".", SESSION],
        [token.replace("u1", "u2"), SESSION],
        [token.replace(SESSION, other), other],
        [token.slice(0, -4), SESSION],
        [token.slice(0, token.lastIndexOf(".")), SESSION],
      ] as const) {
        assert.strictEqual(
          yield* tagOf(replaceTokens.read(text, session)),
          "PatreonStateMismatch",
        );
      }
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(
        yield* tagOf(replaceTokens.read(token, SESSION)),
        "PatreonStateMismatch",
      );
    }).pipe(Effect.provide(withSettings(SECRET))),
  );

  it.effect.prop(
    "comes back as it was",
    { userId: Schema.String.check(Schema.isPattern(/^\w{1,20}$/)) },
    ({ userId }) =>
      Effect.gen(function* () {
        const replaceTokens = yield* ReplaceTokens;
        const token = yield* replaceTokens.create({
          userId,
          sessionHash: SESSION,
        });
        assert.strictEqual(yield* replaceTokens.read(token, SESSION), userId);
      }).pipe(Effect.provide(withSettings(SECRET))),
    { arbitrary: { runs: 20 } },
  );

  it.effect("can't be made or read without our secret", () =>
    Effect.gen(function* () {
      const replaceTokens = yield* ReplaceTokens;
      const mine = { userId: "u1", sessionHash: SESSION };
      assert.strictEqual(
        yield* tagOf(replaceTokens.create(mine)),
        "PatreonError",
      );
      assert.strictEqual(
        yield* tagOf(replaceTokens.read("", SESSION)),
        "PatreonError",
      );
    }).pipe(Effect.provide(withSettings({}))),
  );
});
