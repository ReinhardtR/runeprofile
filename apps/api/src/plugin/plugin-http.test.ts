import { assert, describe, layer } from "@effect/vitest";
import { Context, Effect, Layer } from "effect";

import { Postgres } from "@runeprofile/database/testing";
import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import { QUESTS } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";

import { startApi } from "../recordings/testing/whole-api.ts";
import { ME } from "../testing/world.ts";

const KB = 1024;

class Api extends Context.Service<
  Api,
  {
    readonly post: (
      path: string,
      body: BodyInit,
      headers?: Record<string, string>,
    ) => Effect.Effect<{ readonly status: number; readonly text: string }>;
    readonly get: (path: string) => Effect.Effect<string>;
  }
>()("runeprofile/testing/Api") {
  static readonly layer = Layer.effect(
    Api,
    Effect.map(Postgres.url, (url) => {
      const send = startApi(url);
      return Api.of({
        post: (path, body, headers = { "content-type": "application/json" }) =>
          Effect.promise(() =>
            send(path, { method: "POST", body, headers, duplex: "half" }),
          ),
        get: (path) =>
          Effect.promise(async () => {
            const { text } = await send(path);
            return text;
          }),
      });
    }),
  );
}

const sync = {
  id: ME,
  username: "Me",
  accountType: 0,
  items: {},
  quests: {},
  skills: { Attack: 1_000_000 },
  killCounts: { zulrah: 5 },
};

layer(Api.layer, { excludeTestServices: true })("the plugin", (it) => {
  const FORM = { "content-type": "multipart/form-data; boundary=x" };
  const JSON_BODY = { "content-type": "application/json" };

  describe("size limits", () => {
    for (const [path, max, headers] of [
      ["/profiles/activities", 32 * KB, JSON_BODY],
      ["/profiles/boss-records", 32 * KB, JSON_BODY],
      ["/profiles/set-default-clog-page", 32 * KB, JSON_BODY],
      ["/profiles", 128 * KB, JSON_BODY],
      ["/clans/sync", 128 * KB, JSON_BODY],
      ["/profiles/models", (2 * 512 + 16) * KB, FORM],
    ] as const) {
      it.effect(`of ${path} is ${max / KB} KB and not a byte more`, () =>
        Effect.gen(function* () {
          const api = yield* Api;
          for (const hasLength of [true, false]) {
            const send = (size: number) =>
              hasLength
                ? api.post(path, "a".repeat(size), {
                    ...headers,
                    "content-length": String(size),
                  })
                : api.post(
                    path,
                    new Blob(["a".repeat(size)]).stream(),
                    headers,
                  );
            assert.strictEqual((yield* send(max)).status, 400);
            assert.deepInclude(yield* send(max + 1), {
              status: 413,
              text: JSON.stringify({
                code: "RequestTooLarge",
                message: "This request is too large.",
              }),
            });
          }
        }),
      );
    }

    it.effect("fit everything in the game twice", () =>
      Effect.sync(() => {
        const each = (keys: ReadonlyArray<string | number>, value: number) =>
          Object.fromEntries(keys.map((key) => [key, value]));
        const items = each(Object.keys(COLLECTION_LOG_ITEMS), 65_535);
        const body = JSON.stringify({
          items,
          itemDeltas: items,
          quests: each(
            QUESTS.map(({ id }) => id),
            2,
          ),
          skills: each(SKILLS, 200_000_000),
        });
        assert.isAbove(body.length, 30 * KB);
        assert.isBelow(body.length * 2, 128 * KB);
      }),
    );
  });

  it.effect("gets a short answer to a list of nonsense", () =>
    Effect.gen(function* () {
      const api = yield* Api;
      const { status, text } = yield* api.post(
        "/profiles/activities",
        JSON.stringify({ id: ME, activities: Array(10_000).fill(0) }),
      );
      assert.strictEqual(status, 400);
      assert.isBelow(text.length, KB);
    }),
  );

  it.effect("can't make a second clan with a space that looks the same", () =>
    Effect.gen(function* () {
      const api = yield* Api;
      const clan = {
        name: "The\u00a0Pax ",
        rank: 126,
        icon: 1,
        title: "Owner",
      };
      const body = JSON.stringify({ ...sync, clan });
      assert.strictEqual((yield* api.post("/profiles", body)).status, 200);
      const { members } = JSON.parse(
        yield* api.get("/clans/The%20Pax/members"),
      ) as { members: ReadonlyArray<object> };
      assert.lengthOf(members, 1);
      assert.include(yield* api.get("/profiles/Me"), '"The Pax"');
    }),
  );

  it.effect("gets a 4xx for what isn't a sync, and never breaks us", () =>
    Effect.gen(function* () {
      const api = yield* Api;
      const statusOf = (body: object) =>
        Effect.map(
          api.post("/profiles", JSON.stringify({ ...sync, ...body })),
          ({ status }) => status,
        );
      const bad = [
        { username: "" },
        { username: "thirteenchars" },
        { username: "<img=2>thirteenchars" },
        { username: "<img=2>" },
        { username: "a\0b" },
        // Private servers give every player this one, of account number 0.
        { id: "tlifxqsNyCzxIJnRwtQKuZToQQw=" },
        { id: " tlifxqsNyCzxIJnRwtQKuZToQQw= " },
        { id: "short" },
        { accountType: 2 ** 31 },
        { skills: { Attack: 200_000_001 } },
        { skills: { Attack: 1.5 } },
        { items: { nonsense: 1 } },
        { items: { 20997: 2 ** 31 } },
        { quests: { 6: "2" } },
        { groupName: "\0" },
        { clan: { name: "The Pax" } },
      ];
      assert.deepStrictEqual(
        yield* Effect.forEach(bad, statusOf),
        bad.map(() => 400),
      );
      const plain = yield* api.post("/profiles", JSON.stringify(sync), {
        "content-type": "text/plain",
      });
      assert.strictEqual(plain.status, 415);

      // Things that a sync isn't worth losing for.
      const fine = [
        { username: "<img=22>Me" },
        { username: "<col=ff0000>  Me </col>" },
        { skills: { Attack: 200_000_000, Nonsense: 5 } },
        { items: { 1: 1 }, quests: { 999_999: 2 } },
        { itemDeltas: { 20997: -4, 1: 0.5 } },
        { killCounts: "nope", personalBests: [1] },
        { killCounts: null },
        {
          achievementDiaryTiers: [
            { areaId: 99, tierIndex: 9, completedCount: 1 },
          ],
        },
      ];
      assert.deepStrictEqual(
        yield* Effect.forEach(fine, statusOf),
        fine.map(() => 200),
      );
    }),
  );
});
