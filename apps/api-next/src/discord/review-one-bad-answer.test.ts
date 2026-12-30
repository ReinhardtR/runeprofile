import { assert, it } from "@effect/vitest";
import { Effect, Layer, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { Postgres, insert } from "@runeprofile/database/testing";
import { accountTypeOf } from "@runeprofile/domain/account";

import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { ActivityMessages } from "./activity-messages.ts";
import { Cards } from "./cards.ts";
import { DiscordBot } from "./discord-bot.ts";
import { DiscordMessages } from "./discord-messages.ts";

it.effect("a strange answer about one channel leaves the others alone", () =>
  Effect.gen(function* () {
    const posted: Array<string> = [];
    const client = HttpClient.make((request) =>
      Effect.gen(function* () {
        const isStrange = request.url.includes("/strange/");
        // The others are still on their way when it comes in.
        if (!isStrange) {
          yield* Effect.promise(
            () => new Promise((done) => setTimeout(done, 200)),
          );
        }
        posted.push(request.url);
        return HttpClientResponse.fromWeb(
          request,
          isStrange
            ? new Response("{}", {
                status: 429,
                headers: { "retry-after": "0.0000001" },
              })
            : Response.json({ id: "1" }),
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
    yield* insert(
      "discord_watches",
      ["strange", "first", "second"].map((channelId) => ({
        id: channelId,
        channelId,
        targetType: "player",
        targetId: accountIdOf("Alice"),
      })),
    );
    yield* Effect.exit(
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
    assert.lengthOf(
      posted.filter((url) => !url.includes("/strange/")),
      2,
    );
  }).pipe(Effect.provide(Postgres.layer)),
);
