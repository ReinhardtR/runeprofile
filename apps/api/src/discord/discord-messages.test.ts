import { assert, describe, it } from "@effect/vitest";
import { type Duration, Effect, Fiber, Layer, Option, Redacted } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { TestClock } from "effect/testing";

import { DiscordBot } from "./discord-bot.ts";
import { DiscordMessages, type NotPosted } from "./discord-messages.ts";
import type { Embed } from "./embeds.ts";

const card = (byte: number) => ({
  png: Uint8Array.of(byte),
  alt: `Card ${byte}`,
});

const HELLO: Embed = {
  title: "Hello",
  url: "https://example.com",
  description: "Hello there",
  thumbnail: { url: "https://example.com/hello.png" },
  footer: { text: "Greeting" },
  color: 0,
};

/** Posts to a Discord that gives these answers, one after the other. */
const setUp = Effect.fnUntraced(function* (...answers: Array<Response>) {
  const requests: Array<HttpClientRequest.HttpClientRequest> = [];
  const inits: Array<RequestInit> = [];
  const client = HttpClient.make((request) =>
    Effect.gen(function* () {
      requests.push(request);
      const init = yield* Effect.serviceOption(FetchHttpClient.RequestInit);
      inits.push(Option.getOrThrow(init));
      const answer = answers.shift();
      return answer === undefined
        ? yield* Effect.never
        : HttpClientResponse.fromWeb(request, answer);
    }),
  );
  const discordMessages = yield* Effect.provide(
    DiscordMessages,
    DiscordMessages.layer.pipe(
      Layer.provide([
        Layer.succeed(HttpClient.HttpClient, client),
        Layer.succeed(DiscordBot, {
          applicationId: "a-bot",
          publicKey: "",
          token: Redacted.make("a-token"),
        }),
      ]),
    ),
  );
  const postHello = discordMessages.post("a-channel", [HELLO]);
  return { discordMessages, postHello, requests, inits };
});

const ok = () => Response.json({ id: "1" });
const limited = (seconds?: number) =>
  Response.json(
    { message: "You are being rate limited." },
    {
      status: 429,
      headers: seconds === undefined ? {} : { "retry-after": String(seconds) },
    },
  );

it.effect("cards go along as files, each in an embed of its own", () =>
  Effect.gen(function* () {
    const { discordMessages, requests } = yield* setUp(ok());
    const twice = card(2);
    yield* discordMessages.post("a-channel", [card(1), HELLO, twice, twice]);

    const [request] = requests;
    assert(request !== undefined);
    assert.strictEqual(
      request.url,
      "https://discord.com/api/v10/channels/a-channel/messages",
    );
    assert.strictEqual(request.headers["authorization"], "Bot a-token");
    assert.doesNotHaveAnyKeys(request.headers, ["b3", "traceparent"]);
    assert(request.body._tag === "FormData");
    const { formData } = request.body;
    assert.deepStrictEqual(JSON.parse(formData.get("payload_json") as string), {
      allowed_mentions: { parse: [] },
      embeds: [
        { image: { url: "attachment://activity-0.png" }, color: 0x0d0d0c },
        HELLO,
        { image: { url: "attachment://activity-1.png" }, color: 0x0d0d0c },
        { image: { url: "attachment://activity-2.png" }, color: 0x0d0d0c },
      ],
      attachments: [
        { id: 0, filename: "activity-0.png", description: "Card 1" },
        { id: 1, filename: "activity-1.png", description: "Card 2" },
        { id: 2, filename: "activity-2.png", description: "Card 2" },
      ],
    });
    const file = formData.get("files[1]") as File;
    assert.strictEqual(file.name, "activity-1.png");
    assert.strictEqual(file.type, "image/png");
    assert.deepStrictEqual(
      new Uint8Array(yield* Effect.promise(() => file.arrayBuffer())),
      Uint8Array.of(2),
    );
  }),
);

it.effect("mentions no one, whatever a player is called", () =>
  Effect.gen(function* () {
    const { postHello, requests } = yield* setUp(ok());
    yield* postHello;
    const body = requests[0]?.body;
    assert(body?._tag === "Uint8Array");
    assert.deepStrictEqual(JSON.parse(new TextDecoder().decode(body.body)), {
      allowed_mentions: { parse: [] },
      embeds: [HELLO],
    });
  }),
);

describe("a refusal", () => {
  it.effect("says why", () =>
    Effect.gen(function* () {
      const body = { code: 50013, message: "Missing Permissions" };
      const { postHello } = yield* setUp(Response.json(body, { status: 403 }));
      const error = yield* Effect.flip(postHello);
      assert(error._tag === "DiscordRefusal");
      assert.deepInclude(error, { status: 403, code: 50013 });
      assert.strictEqual(
        error.message,
        `Discord message failed (403): ${JSON.stringify(body)}`,
      );
    }),
  );

  it.effect("can be anything, of any length", () =>
    Effect.gen(function* () {
      const page = new Response("<".repeat(5000), { status: 502 });
      const { postHello } = yield* setUp(page);
      const error = yield* Effect.flip(postHello);
      assert(error._tag === "DiscordRefusal");
      assert.deepInclude(error, {
        status: 502,
        code: null,
        body: "<".repeat(500),
      });
    }),
  );
});

describe("when we post too often", () => {
  const isDoneAfter = Effect.fnUntraced(function* (
    post: Effect.Effect<void, NotPosted>,
    time: Duration.Input,
  ) {
    const posting = yield* Effect.forkChild(Effect.exit(post));
    yield* TestClock.adjust(time);
    return posting.pollUnsafe() !== undefined;
  });

  it.effect("we wait for as long as Discord says, and try again", () =>
    Effect.gen(function* () {
      const answers = [limited(3), ok()];
      const { postHello, requests } = yield* setUp(...answers);
      const posting = yield* Effect.forkChild(postHello);
      yield* TestClock.adjust("2 seconds");
      assert.lengthOf(requests, 1);
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(posting);
      assert.lengthOf(requests, 2);
      // Otherwise their connections stay open.
      assert.isTrue(answers.every(({ bodyUsed }) => bodyUsed));
    }),
  );

  it.effect("we wait a second when Discord doesn't say", () =>
    Effect.gen(function* () {
      const { postHello } = yield* setUp(limited(), ok());
      assert.isTrue(yield* isDoneAfter(postHello, "1 second"));
    }),
  );

  it.effect("we try only once more", () =>
    Effect.gen(function* () {
      const { postHello, requests } = yield* setUp(
        limited(1),
        limited(1),
        ok(),
      );
      assert.isTrue(yield* isDoneAfter(postHello, "1 second"));
      assert.lengthOf(requests, 2);
    }),
  );

  it.effect("we don't wait for long", () =>
    Effect.gen(function* () {
      const { postHello, requests } = yield* setUp(limited(11), ok());
      const error = yield* Effect.flip(postHello);
      assert.include(error, { status: 429 });
      assert.lengthOf(requests, 1);
    }),
  );
});

it.effect("our token doesn't go along with a redirect", () =>
  Effect.gen(function* () {
    const { postHello, inits } = yield* setUp(ok());
    yield* postHello;
    assert.deepStrictEqual(inits, [{ redirect: "manual" }]);
  }),
);

it.effect("a message is sent, also when the answer never ends", () =>
  Effect.gen(function* () {
    const { postHello } = yield* setUp(new Response(new ReadableStream()));
    const posting = yield* Effect.forkChild(postHello);
    yield* TestClock.adjust("2 seconds");
    yield* Fiber.join(posting);
  }),
);

it.effect("a Discord that never answers is given up on", () =>
  Effect.gen(function* () {
    const { postHello } = yield* setUp();
    const posting = yield* Effect.forkChild(Effect.flip(postHello));
    yield* TestClock.adjust("10 seconds");
    const error = yield* Fiber.join(posting);
    assert(error._tag === "HttpClientError");
    assert.strictEqual(error.reason._tag, "TransportError");
  }),
);
