import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer, Redacted } from "effect";
import { TestClock } from "effect/testing";

import { Postgres, insert } from "@runeprofile/database/testing";
import { accountTypeOf } from "@runeprofile/domain/account";

import { Bucket } from "../platform/bucket.ts";
import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { ActivityMessages } from "./activity-messages.ts";
import { Cards } from "./cards.ts";
import { DiscordBot } from "./discord-bot.ts";
import { type Contents, DiscordMessages } from "./discord-messages.ts";

it.effect("a channel gets an embed when R2 never gives the model", () =>
  Effect.gen(function* () {
    const posted: Array<Contents> = [];
    const layer = ActivityMessages.layer.pipe(
      Layer.provide([
        Cards.layer.pipe(
          Layer.provide(
            Bucket.layer({
              get: () => new Promise(() => {}),
            } as unknown as R2Bucket),
          ),
        ),
        Kv.layer(memoryKv().namespace),
        Layer.succeed(DiscordBot, {
          applicationId: "a-bot",
          publicKey: "",
          token: Redacted.make(""),
        }),
        Layer.succeed(DiscordMessages, {
          post: (_, contents) =>
            Effect.sync(() => {
              posted.push(contents);
            }),
        }),
      ]),
    );
    const { post } = yield* Effect.provide(ActivityMessages, layer);
    yield* insertMember("Alice");
    yield* insert("discord_watches", {
      id: "a-watch",
      channelId: "a-channel",
      targetType: "player",
      targetId: accountIdOf("Alice"),
    });

    const posting = yield* Effect.forkChild(
      asRequest(
        post({
          accountId: accountIdOf("Alice"),
          username: "Alice",
          accountType: accountTypeOf(1),
          clanName: null,
          activities: [
            { type: "level_up", data: { name: "Attack", level: 99 } },
          ],
        }),
      ),
    );
    // Queries take real time, and the clock of a test stands still.
    yield* Effect.promise(() => new Promise((done) => setTimeout(done, 1000)));
    yield* TestClock.adjust("20 seconds");
    yield* Effect.promise(() => new Promise((done) => setTimeout(done, 200)));
    yield* Fiber.interrupt(posting);
    assert.lengthOf(posted, 1);
  }).pipe(Effect.provide(Postgres.layer)),
);
