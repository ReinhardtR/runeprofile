import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { createHash } from "node:crypto";
import { vi } from "vitest";

import { insert } from "@runeprofile/database/testing";

import { changesOf } from "../testing/changes.ts";
import { uuid } from "../testing/rows.ts";
import { withApp } from "../testing/with-app.ts";
import { type Worker, withWorker } from "../testing/worker.ts";

const { role } = HtmlLocator;

type Client = Worker["Service"]["client"];

const create = (client: Client, n = 1) =>
  client.apiKeys.create({
    payload: { id: uuid(n), name: "My app", tier: "partner" },
  });

const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

describe("API keys", () => {
  it.live("are shown once, saved as a hash and never logged", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const log = vi.spyOn(console, "log");
        const { changes, result } = yield* changesOf(create(client));
        assert.match(result.key, /^rp_[0-9a-f]{32}$/);
        const { api_keys, ...others } = changes;
        assert.deepStrictEqual(others, {});
        const [row] = api_keys?.came ?? [];
        assert.deepStrictEqual(row, {
          id: uuid(1),
          key_hash: hashOf(result.key),
          name: "My app",
          tier: "partner",
          active: true,
          created_at: row?.["created_at"],
        });
        const [listed, ...rest] = yield* client.apiKeys.list();
        assert.deepStrictEqual(rest, []);
        assert.deepStrictEqual(listed, {
          id: uuid(1),
          name: "My app",
          tier: "partner",
          isActive: true,
          createdAt: listed?.createdAt,
        });
        assert.notInclude(JSON.stringify(log.mock.calls), result.key);
        log.mockRestore();
      }),
    ),
  );

  it.live("are made once for a double click", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const attempts = yield* Effect.all(
          [Effect.result(create(client)), Effect.result(create(client))],
          { concurrency: "unbounded" },
        );
        assert.sameMembers(
          attempts.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );
        assert.strictEqual((yield* client.apiKeys.list()).length, 1);
        // The answer was lost. It says what to do now.
        const again = yield* Effect.flip(create(client));
        assert.include(again.message, "delete it and make another one");
      }),
    ),
  );

  it.live("are each their own in two tabs", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const [one, two] = yield* Effect.all(
          [create(client, 1), create(client, 2)],
          { concurrency: "unbounded" },
        );
        assert.notStrictEqual(one.key, two.key);
        assert.strictEqual((yield* client.apiKeys.list()).length, 2);
      }),
    ),
  );

  it.live("change one by one, and the API forgets them at once", () =>
    withWorker(({ client, outside: { kv } }) =>
      Effect.gen(function* () {
        const key = (n: number) => ({
          id: uuid(n),
          keyHash: `hash ${n}`,
          name: `Key ${n}`,
        });
        yield* insert("api_keys", [key(1), key(2)]);
        const remembered = () => {
          kv.set("api_key:hash 1", "{}").set("api_key:hash 2", "{}");
        };

        remembered();
        const off = client.apiKeys.setActive({
          payload: { id: uuid(1), isActive: false },
        });
        const { changes } = yield* changesOf(off);
        assert.deepStrictEqual(changes["api_keys"]?.came, [
          { ...changes["api_keys"]?.went[0], active: false },
        ]);
        assert.deepStrictEqual([...kv.keys()], ["api_key:hash 2"]);
        // The same from another tab doesn't turn it on again.
        assert.deepStrictEqual((yield* changesOf(off)).changes, {});

        remembered();
        const tier = yield* changesOf(
          client.apiKeys.setTier({
            payload: { id: uuid(1), tier: "partner" },
          }),
        );
        assert.deepStrictEqual(tier.changes["api_keys"]?.came, [
          { ...tier.changes["api_keys"]?.went[0], tier: "partner" },
        ]);
        assert.deepStrictEqual([...kv.keys()], ["api_key:hash 2"]);

        remembered();
        const remove = client.apiKeys.remove({ payload: { id: uuid(1) } });
        yield* remove;
        assert.deepStrictEqual([...kv.keys()], ["api_key:hash 2"]);
        assert.deepStrictEqual(
          (yield* client.apiKeys.list()).map(({ name }) => name),
          ["Key 2"],
        );
        const gone = yield* Effect.flip(remove);
        assert.strictEqual(gone.message, "This key isn't there anymore.");
      }),
    ),
  );
});

it.effect("a key that was turned off is said to work for a while", () =>
  withApp({ url: "/api-keys" }, ({ play }) =>
    Effect.gen(function* () {
      yield* play.click(role("button", { name: "Turn off Example app" }));
      yield* TestClock.adjust("1 second");
      yield* play
        .expect(
          Locator.text(
            "Turned off Example app. It can work for 5 more minutes.",
          ),
        )
        .toExist();
      yield* play.click(role("button", { name: "Delete Example app" }));
      yield* play
        .expect(Locator.text(/^It can work for 5 more minutes\./))
        .toExist();
    }),
  ),
);
