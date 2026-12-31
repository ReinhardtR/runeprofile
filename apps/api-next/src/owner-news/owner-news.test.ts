import { assert, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestConsole } from "effect/testing";

import { TestLayer, World } from "../testing/world.ts";
import { OwnerNews } from "./owner-news.ts";

it.effect("names can't bring links or formatting", () =>
  Effect.gen(function* () {
    const { news } = yield* World;
    const ownerNews = yield* OwnerNews;
    yield* ownerNews.newMember({
      name: " [x](https://evil.example) ",
      tier: null,
    });
    yield* ownerNews.newMember({ name: null, tier: "clan" });
    yield* ownerNews.patreonConnected("Example", "supporter");
    yield* ownerNews.clanReview("The Pax", "Example");
    assert.deepStrictEqual(
      news.map(({ fields }) => fields.map(({ value }) => value)),
      [
        ["\\[x\\]\\(https\\://evil.example\\)", "Not known yet"],
        ["Hidden", "Clan Supporter"],
        ["Example", "Supporter"],
        ["The Pax", "Example"],
      ],
    );
  }).pipe(Effect.provide(TestLayer)),
);

const SECRET = "https://webhook.test/secret";

const answering = (status: number, url: string) =>
  OwnerNews.layer.pipe(
    Layer.provide([
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.succeed(
            HttpClientResponse.fromWeb(request, new Response("", { status })),
          ),
        ),
      ),
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({ CLAN_REVIEW_WEBHOOK_URL: url }),
      ),
    ]),
  );

it.effect("a failure is logged, without the secret address", () =>
  Effect.gen(function* () {
    const ownerNews = yield* OwnerNews;
    yield* ownerNews.clanReview("The Pax", "Example");
    const logged = JSON.stringify(yield* TestConsole.logLines);
    assert.include(logged, "Owner news failed");
    assert.notInclude(logged, "secret");
  }).pipe(Effect.provide(answering(500, SECRET))),
);

it.effect("nothing is sent without an address", () =>
  Effect.gen(function* () {
    const ownerNews = yield* OwnerNews;
    yield* ownerNews.clanReview("The Pax", "Example");
    assert.deepStrictEqual(yield* TestConsole.logLines, []);
  }).pipe(Effect.provide(answering(500, ""))),
);
