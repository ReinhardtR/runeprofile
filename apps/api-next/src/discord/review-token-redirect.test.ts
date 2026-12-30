import { assert, it } from "@effect/vitest";
import { Effect, Layer, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";

import { DiscordBot } from "./discord-bot.ts";
import { DiscordMessages } from "./discord-messages.ts";

it.effect("the token stays with Discord when it sends us elsewhere", () =>
  Effect.gen(function* () {
    const asked: Array<RequestInit | undefined> = [];
    const fetch = async (_: unknown, init?: RequestInit) => {
      asked.push(init);
      return Response.json({ id: "1" });
    };
    const discord = yield* Effect.provide(
      DiscordMessages,
      DiscordMessages.layer.pipe(
        Layer.provide([
          FetchHttpClient.layer,
          Layer.succeed(DiscordBot, {
            applicationId: "a-bot",
            publicKey: "",
            token: Redacted.make("a-token"),
          }),
        ]),
      ),
    );
    yield* discord
      .post("a-channel", [])
      .pipe(
        Effect.provideService(
          FetchHttpClient.Fetch,
          fetch as typeof globalThis.fetch,
        ),
      );
    // With our compatibility date, a Worker sends "authorization" along to
    // wherever a redirect goes. Node and browsers don't, so this looks at how
    // we ask.
    assert.strictEqual(asked[0]?.redirect, "manual");
  }),
);
