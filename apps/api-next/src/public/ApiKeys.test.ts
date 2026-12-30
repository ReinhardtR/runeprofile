import { assert, it } from "@effect/vitest";
import { Console, Effect, Layer, Option } from "effect";
import { Digest } from "effect/crypto";
import { vi } from "vitest";

import { Postgres, insert } from "@runeprofile/database/testing";

import { Kv } from "../platform/Kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { ApiKeys } from "./ApiKeys.ts";

it.effect("knows a key when KV can't save it", () =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest;
    const keyHash = yield* digest.digestHex(
      Digest.sha256,
      new TextEncoder().encode("a-key"),
    );
    yield* insert("api_keys", { id: "one", keyHash, name: "Test" });
    const error = vi.fn<Console.Console["error"]>();

    const keys = yield* ApiKeys;
    const { answer } = yield* asRequest(keys.find("a-key")).pipe(
      Effect.provideService(Console.Console, { ...globalThis.console, error }),
    );

    assert.isTrue(Option.isSome(answer));
    assert.include(error.mock.calls.flat().join(" "), "limit reached");
  }).pipe(
    Effect.provide(
      ApiKeys.layer.pipe(
        Layer.provide(Kv.layer(memoryKv({ isFull: true }).namespace)),
        Layer.provideMerge([Postgres.layer, Digest.layerWebCrypto]),
      ),
    ),
  ),
);
