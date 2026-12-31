import { assert, layer } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { TestClock } from "effect/testing";
import { afterEach, beforeEach, vi } from "vitest";

import { retryReads } from "./retry-reads.ts";

const tab = Object.assign(new EventTarget(), { visibilityState: "visible" });
const page = Object.assign(new EventTarget(), { onLine: true });

beforeEach(() => {
  page.onLine = true;
  tab.visibilityState = "visible";
  vi.stubGlobal("window", page);
  vi.stubGlobal("navigator", page);
  vi.stubGlobal("document", tab);
});
afterEach(() => vi.unstubAllGlobals());

const cutOff = () =>
  new Response(
    new ReadableStream({ start: (body) => body.error(new Error("cut off")) }),
  );

/** Gives these answers in turn, and the last one from then on. */
const clientWith = (
  answers: readonly [...Array<() => Response>, () => Response],
  retries = 3,
) => {
  let tries = 0;
  const client = HttpClient.make(
    (request: HttpClientRequest.HttpClientRequest) =>
      Effect.sync(() => {
        const answer = answers[Math.min(tries, answers.length - 1)];
        tries += 1;
        return HttpClientResponse.fromWeb(request, answer?.() ?? cutOff());
      }),
  ).pipe(retryReads(retries));
  return { client, tries: () => tries };
};

const status =
  (code: number, headers: Record<string, string> = {}) =>
  () =>
    new Response("{}", { status: code, headers });

layer(Layer.empty)("reading from the API", (it) => {
  it.effect("tries again after 1, 2 and 4 seconds, then gives up", () =>
    Effect.gen(function* () {
      const { client, tries } = clientWith([status(503)]);
      const reading = yield* Effect.forkChild(
        client.get("http://api.test/clans/Example/members"),
      );
      const seen: Array<number> = [];
      for (const wait of [999, 1, 1999, 1, 3999, 1] as const) {
        yield* TestClock.adjust(wait);
        seen.push(tries());
      }
      assert.deepStrictEqual(seen, [1, 2, 2, 3, 3, 4]);
      assert.strictEqual((yield* Fiber.join(reading)).status, 503);
    }),
  );

  it.effect("tries again when an answer is cut off", () =>
    Effect.gen(function* () {
      const { client } = clientWith([cutOff, status(200)]);
      const reading = yield* Effect.forkChild(
        client.get("http://api.test/clans/Example/members"),
      );
      yield* TestClock.withLive(Effect.sleep("10 millis"));
      yield* TestClock.adjust("1 second");
      assert.strictEqual((yield* Fiber.join(reading)).status, 200);
    }),
  );

  it.effect("tries once when another try can't help", () =>
    Effect.gen(function* () {
      const missing = clientWith([status(404)]);
      yield* missing.client.get("http://api.test/clans/Example/members");
      const busy = clientWith([status(429, { "retry-after": "60" })]);
      yield* busy.client.get("http://api.test/clans/Example/members");
      const moments = clientWith([status(500)]);
      yield* moments.client.get("http://api.test/clans/Example/moments");
      const page = clientWith([status(500)]);
      yield* page.client.get("http://api.test/profiles/Example");
      const onServer = clientWith([status(500)], 0);
      yield* onServer.client.get("http://api.test/clans/Example/members");
      assert.deepStrictEqual(
        [missing, busy, moments, page, onServer].map(({ tries }) => tries()),
        [1, 1, 1, 1, 1],
      );
    }),
  );

  it.effect("tries a change once, and a list of players again", () =>
    Effect.gen(function* () {
      const change = clientWith([status(500)]);
      yield* change.client.post("http://api.test/customize/look");
      assert.strictEqual(change.tries(), 1);

      const players = clientWith([status(500), status(200)]);
      yield* Effect.forkChild(
        players.client.post("http://api.test/hiscores/batch"),
      );
      yield* TestClock.adjust("1 second");
      assert.strictEqual(players.tries(), 2);
    }),
  );

  it.effect("stops when nobody waits for the answer any more", () =>
    Effect.gen(function* () {
      const { client, tries } = clientWith([status(500)]);
      const reading = yield* Effect.forkChild(
        client.get("http://api.test/clans/Example/members"),
      );
      yield* TestClock.adjust("500 millis");
      yield* Fiber.interrupt(reading);
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(tries(), 1);
    }),
  );

  it.effect("waits while the page is offline", () =>
    Effect.gen(function* () {
      page.onLine = false;
      const { client, tries } = clientWith([status(500), status(200)]);
      const reading = yield* Effect.forkChild(
        client.get("http://api.test/clans/Example/members"),
      );
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(tries(), 1);

      page.onLine = true;
      page.dispatchEvent(new Event("online"));
      yield* TestClock.adjust("1 second");
      assert.strictEqual((yield* Fiber.join(reading)).status, 200);
    }),
  );

  it.effect(
    "gives an answer to a hidden tab, but doesn't try again there",
    () =>
      Effect.gen(function* () {
        tab.visibilityState = "hidden";
        const found = yield* clientWith([status(200)]).client.get(
          "http://api.test/clans/Example/members",
        );
        assert.strictEqual(found.status, 200);

        const { client, tries } = clientWith([status(500), status(200)]);
        const reading = yield* Effect.forkChild(
          client.get("http://api.test/clans/Example/members"),
        );
        yield* TestClock.adjust("1 minute");
        assert.strictEqual(tries(), 1);

        tab.visibilityState = "visible";
        tab.dispatchEvent(new Event("visibilitychange"));
        assert.strictEqual((yield* Fiber.join(reading)).status, 200);
      }),
  );
});
