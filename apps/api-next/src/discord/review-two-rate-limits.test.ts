import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { Postgres, insert } from "@runeprofile/database/testing";
import { accountTypeOf } from "@runeprofile/domain/account";

import { Background } from "../platform/background.ts";
import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { ActivityMessages } from "./activity-messages.ts";
import { Cards } from "./cards.ts";
import { DiscordBot } from "./discord-bot.ts";
import { DiscordMessages } from "./discord-messages.ts";

const aMoment = Effect.promise(
  () => new Promise((done) => setTimeout(done, 300)),
);

it.effect("two messages that each wait 10 seconds both arrive", () =>
  Effect.gen(function* () {
    let asked = 0;
    let arrived = 0;
    const client = HttpClient.make((request) =>
      Effect.sync(() => {
        asked += 1;
        if (asked % 2 === 0) arrived += 1;
        return HttpClientResponse.fromWeb(
          request,
          asked % 2 === 0
            ? Response.json({ id: "1" })
            : new Response("{}", {
                status: 429,
                headers: { "retry-after": "10" },
              }),
        );
      }),
    );
    const bot = Layer.succeed(DiscordBot, {
      applicationId: "a-bot",
      publicKey: "",
      token: Redacted.make(""),
    });
    const layer = ActivityMessages.layer.pipe(
      Layer.provide([
        DiscordMessages.layer.pipe(
          Layer.provide([Layer.succeed(HttpClient.HttpClient, client), bot]),
        ),
        Kv.layer(memoryKv().namespace),
        bot,
        Layer.succeed(Cards, {
          portraitOf: () => Effect.succeed(""),
          draw: () => Effect.die("Not here"),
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

    const news = post({
      accountId: accountIdOf("Alice"),
      username: "Alice",
      accountType: accountTypeOf(1),
      clanName: null,
      activities: Array.from({ length: 12 }, (_, i) => ({
        type: "level_up" as const,
        data: { name: "Attack", level: 99 - i },
      })),
    });
    // Like a sync does it: after the answer.
    const request = yield* Effect.forkChild(
      asRequest(
        Effect.flatMap(Background, ({ run }) => run("Telling Discord", news)),
      ),
    );
    // Queries take real time, and the clock of a test stands still.
    yield* aMoment;
    for (let second = 0; second < 29; second++) {
      yield* TestClock.adjust("1 second");
    }
    yield* aMoment;
    yield* Fiber.interrupt(request);
    assert.strictEqual(arrived, 2);
  }).pipe(Effect.provide(Postgres.layer)),
);
