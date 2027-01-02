import { assert, describe, it } from "@effect/vitest";
import { Cause, Effect, Formatter, Redacted, Schema } from "effect";
import { Headers, HttpClientError, HttpClientRequest } from "effect/http";
import { TestConsole } from "effect/testing";

import * as LogLine from "./log-line.ts";
import * as Logs from "./logs.ts";

const OWN = "a secret-of-ours, in no shape anyone knows";
const logs = Logs.make({
  PATREON_CLIENT_SECRET: OWN,
  DISCORD_APPLICATION: "1",
});

const url = (secret: string) =>
  `https://discord.com/api/webhooks/1234/${secret}`;
const request = (secret: string) =>
  HttpClientRequest.post(url(secret)).pipe(
    HttpClientRequest.setHeader("authorization", `Bot ${secret}`),
    HttpClientRequest.setHeader("cookie", `__Host-session=${secret}; a=b`),
  );

/** All the ways that a secret can be in something that we log. */
const carriers: ReadonlyArray<(secret: string) => unknown> = [
  (secret) => Redacted.make(secret),
  (secret) => Headers.fromInput({ authorization: `Bot ${secret}` }),
  request,
  (secret) =>
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request: request(secret) }),
    }),
  (secret) => ({ Authorization: `Bot ${secret}`, status: 500 }),
  (secret) => ({ authorization: ["Digest", secret] }),
  (secret) => ({ "Set-Cookie": `__Host-session=${secret}; Path=/` }),
  (secret) => ({ access_token: secret }),
  (secret) => `authorization: ${secret}`,
  (secret) => `Cookie: a=b; other=${secret}\nAccept: */*`,
  (secret) => `POST ${url(secret)} went wrong`,
  (secret) => `/to?next=${encodeURIComponent(url(secret))}`,
  (secret) => `Sent "Bearer ${secret}" to them`,
  (secret) => `refresh_token=${secret}&grant_type=refresh_token`,
  (secret) => `postgresql://someone:${secret}@example.com/main`,
];

const wrappers: ReadonlyArray<(inside: unknown) => unknown> = [
  (inside) => ({ inside, more: 1n }),
  (inside) => [null, inside],
  (inside) => ({
    get inside() {
      return inside;
    },
  }),
  (inside) => Object.assign(new Error("Broken"), { inside }),
  (inside) => new Error("Broken", { cause: inside }),
  (inside) => new Error(String(inside)),
  (inside) => Formatter.formatJson(inside),
  (inside) => {
    const circular: Record<string, unknown> = { inside };
    circular["itself"] = circular;
    return circular;
  },
];

/** What is written when it is logged in every way there is. */
const written = Effect.fnUntraced(function* (logged: unknown) {
  yield* Effect.logError("Something failed", logged).pipe(
    Effect.andThen(Effect.logError("Something failed", Cause.fail(logged))),
    Effect.andThen(Effect.logError("Something failed", Cause.die(logged))),
    Effect.andThen(Effect.logInfo(logged)),
    Effect.andThen(
      Effect.annotateLogs(Effect.logWarning("Annotated"), { logged }),
    ),
    Effect.provide(logs.forCron("* * * * *")),
  );
  const lines = [
    ...(yield* TestConsole.logLines),
    ...(yield* TestConsole.errorLines),
    logs.toSafeLine({ event: "http_request", logged }),
  ];
  return lines.map((line) => JSON.stringify(line));
});

const indexOf = (all: ReadonlyArray<unknown>) =>
  Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: all.length - 1 }));

describe("a line in the log", () => {
  it.effect.prop(
    "never has a secret, however deep it is",
    {
      secret: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{20,70}$/)),
      carrier: indexOf(carriers),
      around: Schema.Array(indexOf(wrappers)).check(Schema.isMaxLength(6)),
    },
    ({ secret, carrier, around }) =>
      Effect.gen(function* () {
        const logged = around.reduce<unknown>(
          (inside, wrapper) => wrappers[wrapper]?.(inside),
          carriers[carrier]?.(secret),
        );
        for (const line of yield* written(logged)) {
          assert.notInclude(line, secret);
        }
      }),
    { arbitrary: { runs: 1000 } },
  );

  it.effect("never has a secret from our settings", () =>
    Effect.gen(function* () {
      const lines = yield* written([`It said ${OWN}`, { [`x ${OWN}`]: OWN }]);
      for (const line of lines) assert.notInclude(line, OWN);
    }),
  );

  it("has the rest", () => {
    const line = {
      message: ["Unexpected token '<' at 5", null, true, 1.5],
      api_key_name: "A bot",
      nested: { status: 403, headers: { accept: "*/*" } },
    };
    assert.deepStrictEqual(LogLine.make({})(line), line);
  });

  it.effect.prop(
    "has a maximum size",
    {
      part: Schema.NonEmptyString,
      times: Schema.Int.check(
        Schema.isBetween({ minimum: 1, maximum: 10_000 }),
      ),
    },
    ({ part, times }) =>
      Effect.sync(() => {
        const long = part.repeat(times);
        const line = logs.toSafeLine({
          ray: "a-ray",
          message: long,
          cause: { long },
          annotations: [long],
        });
        assert.isAtMost(JSON.stringify(line).length, LogLine.MAX_LINE);
        assert.strictEqual(line["ray"], "a-ray");
      }),
    { arbitrary: { runs: 50 } },
  );
});
