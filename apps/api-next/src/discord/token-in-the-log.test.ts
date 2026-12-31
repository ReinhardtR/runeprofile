import { assert, layer } from "@effect/vitest";
import { Context, Effect, Layer, Redacted } from "effect";
import { beforeEach, vi } from "vitest";

import { Database } from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import { ID, seed } from "../recordings/testing/seed.ts";
import { startApi } from "../recordings/testing/whole-api.ts";
import { startOver } from "../recordings/testing/world.ts";

/** Sends a drop of a player that a channel watches, while Discord is away. */
class Logged extends Context.Service<
  Logged,
  { readonly aFailedPost: Effect.Effect<string> }
>()("runeprofile/testing/Logged") {
  static readonly layer = Layer.unwrap(
    Effect.map(Postgres.url, (url) =>
      Layer.effect(
        Logged,
        Effect.gen(function* () {
          const send = startApi(url);
          yield* seed;
          return Logged.of({
            aFailedPost: Effect.promise(async () => {
              vi.stubGlobal("fetch", async () => {
                throw new TypeError("Network connection lost.");
              });
              const error = vi
                .spyOn(console, "error")
                .mockReset()
                .mockImplementation(() => {});
              await send("/profiles/activities", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  id: ID.alice,
                  activities: [
                    {
                      type: "valuable_drop",
                      data: { itemId: 4151, value: 5_000_000 },
                    },
                  ],
                }),
              });
              return JSON.stringify(error.mock.calls);
            }),
          });
        }),
      ).pipe(Layer.provide(Database.layer(Redacted.make(url)))),
    ),
  );
}

beforeEach(startOver);

layer(Logged.layer, { excludeTestServices: true })(
  "the log of a post that Discord never got",
  (it) => {
    it.effect("doesn't have the token of our bot", () =>
      Effect.gen(function* () {
        const discord = yield* Logged;
        const logged = yield* discord.aFailedPost;
        assert.include(logged, "Posting to a channel failed");
        // `DISCORD_TOKEN` in the environment of the tests.
        assert.notInclude(logged, "discord-token");
      }),
    );
  },
);
