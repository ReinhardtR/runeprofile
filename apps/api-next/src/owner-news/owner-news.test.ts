import { assert, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock, TestConsole } from "effect/testing";

import type { FakeProfile } from "@runeprofile/runescape/fake-profile-report";

import { RateLimiters } from "../platform/rate-limiters.ts";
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

const answeringWith = (httpClient: HttpClient.HttpClient, url: string) =>
  OwnerNews.layer.pipe(
    Layer.provide([
      Layer.succeed(RateLimiters, { allows: () => Effect.succeed(true) }),
      Layer.succeed(HttpClient.HttpClient, httpClient),
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({ CLAN_REVIEW_WEBHOOK_URL: url }),
      ),
    ]),
  );

const answering = (status: number, url: string) =>
  answeringWith(
    HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(request, new Response("", { status })),
      ),
    ),
    url,
  );

it.effect("a failure is logged, without the secret address", () =>
  Effect.gen(function* () {
    const ownerNews = yield* OwnerNews;
    const telling = yield* Effect.forkChild(
      ownerNews.clanReview("The Pax", "Example"),
    );
    yield* TestClock.adjust("20 seconds");
    assert.isFalse(yield* Fiber.join(telling));
    const logged = JSON.stringify(yield* TestConsole.logLines);
    assert.include(logged, "Owner news failed");
    assert.notInclude(logged, "secret");
  }).pipe(Effect.provide(answering(500, SECRET))),
);

it.effect("waits for as long as Discord says", () => {
  let asked = 0;
  const busyOnce = HttpClient.make((request) =>
    Effect.sync(() => {
      asked += 1;
      return HttpClientResponse.fromWeb(
        request,
        asked === 1
          ? Response.json(
              { retry_after: 5 },
              { status: 429, headers: { "retry-after": "5" } },
            )
          : new Response(null, { status: 204 }),
      );
    }),
  );
  return Effect.gen(function* () {
    const ownerNews = yield* OwnerNews;
    const telling = yield* Effect.forkChild(
      ownerNews.clanReview("The Pax", "Example"),
    );
    yield* TestClock.adjust("4 seconds");
    assert.strictEqual(asked, 1);
    yield* TestClock.adjust("1 second");
    assert.isTrue(yield* Fiber.join(telling));
  }).pipe(Effect.provide(answeringWith(busyOnce, SECRET)));
});

it.effect("made-up profiles leave room for other news", () =>
  Effect.gen(function* () {
    const world = yield* World;
    const ownerNews = yield* OwnerNews;
    world.takesFakeProfileNews = false;
    const fake = { sign: "skills", skills: {}, quests: {}, items: {} };
    const profile = {
      ...fake,
      accountType: 0,
      hiscores: null,
      sameNameUpdatedAt: null,
    } as unknown as FakeProfile;
    yield* ownerNews.refusedProfile("Example", profile, "");
    yield* ownerNews.automaticBan("Example", profile, 3);
    yield* ownerNews.clanReview("The Pax", "Example");
    assert.deepStrictEqual(
      world.news.map(({ title }) => title),
      ["A clan page waits for approval"],
    );
  }).pipe(Effect.provide(TestLayer)),
);

it.effect("nothing is sent without an address", () =>
  Effect.gen(function* () {
    const ownerNews = yield* OwnerNews;
    yield* ownerNews.clanReview("The Pax", "Example");
    assert.deepStrictEqual(yield* TestConsole.logLines, []);
  }).pipe(Effect.provide(answering(500, ""))),
);
