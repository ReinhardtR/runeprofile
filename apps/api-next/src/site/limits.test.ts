import { assert, layer } from "@effect/vitest";
import { Context, Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";

import { Postgres } from "@runeprofile/database/testing";

import { startApi } from "../recordings/testing/whole-api.ts";
import {
  hitRateLimit,
  startOver,
  takeNotes,
} from "../recordings/testing/world.ts";
import { ME } from "../testing/world.ts";

const sync = {
  id: ME,
  username: "Me",
  accountType: 0,
  items: {},
  quests: {},
  skills: { Attack: 1_000_000 },
  killCounts: { zulrah: 5 },
};

/** Sends a body from someone with an address, and says what it caused. */
class Visitor extends Context.Service<
  Visitor,
  (
    path: string,
    body: object,
    headers?: Record<string, string>,
  ) => Effect.Effect<{ readonly status: number; readonly notes: string }>
>()("runeprofile/testing/Visitor") {
  static readonly layer = Layer.effect(
    Visitor,
    Effect.map(Postgres.url, (url) => {
      const send = startApi(url);
      return Visitor.of(
        (path, body, headers = { "cf-connecting-ip": "192.0.2.1" }) =>
          Effect.promise(async () => {
            takeNotes();
            const { status } = await send(path, {
              method: "POST",
              body: body instanceof FormData ? body : JSON.stringify(body),
              headers: {
                ...headers,
                ...(!(body instanceof FormData) && {
                  "content-type": "application/json",
                }),
              },
            });
            return { status, notes: takeNotes() };
          }),
      );
    }),
  );
}

beforeEach(startOver);

layer(Visitor.layer, { excludeTestServices: true })(
  "who sends too much",
  (it) => {
    it.effect("is refused where the plugin can wait", () =>
      Effect.gen(function* () {
        const send = yield* Visitor;
        assert.strictEqual((yield* send("/profiles", sync)).status, 200);
        hitRateLimit();
        const model = new FormData();
        model.set("accountId", ME);
        model.set("model", new File(["a"], "model.glb"));
        for (const [path, body] of [
          ["/profiles", sync],
          ["/profiles/boss-records", { id: ME, killCounts: { zulrah: 6 } }],
          ["/profiles/models", model],
        ] as const) {
          const { status } = yield* send(path, body);
          assert.strictEqual(status, 429, path);
        }
      }),
    );

    it.effect("isn't refused when a drop would be lost", () =>
      Effect.gen(function* () {
        const send = yield* Visitor;
        const log = vi.spyOn(console, "log");
        hitRateLimit();
        const { status, notes } = yield* send("/profiles/activities", {
          id: ME,
          activities: [
            { type: "valuable_drop", data: { itemId: 4151, value: 1 } },
          ],
        });
        assert.strictEqual(status, 200);
        assert.include(notes, "rate limit plugin for 192.0.2.1");
        assert.deepInclude(log.mock.lastCall?.[0], { over_rate_limit: true });
      }),
    );

    it.effect("can't ask the hiscores through us", () =>
      Effect.gen(function* () {
        const send = yield* Visitor;
        const body = { usernames: ["Example"], leaderboard: "normal" };
        const path = "/hiscores/batch";
        assert.include((yield* send(path, body)).notes, "hiscore_oldschool");
        hitRateLimit();
        const { status, notes } = yield* send(path, body);
        assert.strictEqual(status, 429);
        assert.strictEqual(notes, "rate limit hiscores for 192.0.2.1");
      }),
    );

    it.effect("isn't our own website, that makes a page for someone", () =>
      Effect.gen(function* () {
        const send = yield* Visitor;
        hitRateLimit();
        assert.strictEqual((yield* send("/profiles", sync, {})).status, 200);
      }),
    );
  },
);
