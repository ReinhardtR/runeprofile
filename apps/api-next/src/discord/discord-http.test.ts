import { afterAll, assert, beforeAll, describe, it, vi } from "vitest";

import * as App from "../app.ts";
import {
  envOf,
  signLikeDiscord,
  standIn,
} from "../recordings/testing/world.ts";

/** Nothing listens there. */
const NO_DATABASE = "postgresql://nobody@127.0.0.1:1/none";

beforeAll(standIn);
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const send = async (init: RequestInit) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  log.mockClear();
  const response = await App.make(envOf(NO_DATABASE)).fetch(
    new Request("https://api.runeprofile.com/discord", init) as Request<
      unknown,
      IncomingRequestCfProperties
    >,
    { waitUntil: () => {} },
  );
  return {
    status: response.status,
    text: await response.text(),
    line: log.mock.calls[0]?.[0],
  };
};

const signed = (body: string, seconds?: number) => ({
  method: "POST",
  body,
  headers: signLikeDiscord(body, seconds),
});
const PING = JSON.stringify({ type: 1 });

describe("a command", () => {
  it("has to come from Discord", async () => {
    assert.deepInclude(await send(signed(PING)), {
      status: 200,
      text: '{"type":1}',
    });
    const { headers } = signed(PING);
    const forged = { method: "POST", body: '{"type":2}', headers };
    assert.strictEqual((await send(forged)).status, 401);
    const nonsense = { ...headers, "x-signature-ed25519": "nonsense" };
    assert.strictEqual(
      (await send({ ...forged, body: PING, headers: nonsense })).status,
      401,
    );
  });

  it("is of a kind that we know", async () => {
    assert.deepInclude(await send(signed('{"type":6}')), {
      status: 400,
      text: '{"error":"Unknown Type"}',
    });
  });

  it("is in the log", async () => {
    const { line } = await send(
      signed(JSON.stringify({ type: 2, data: { type: 1, name: "watch" } })),
    );
    assert.deepInclude(line, {
      discord_interaction_type: 2,
      discord_command: "watch",
    });
  });

  it("has a reply when our database is down", async () => {
    const options = [
      { type: 2, name: "player", options: [{ type: 1, name: "list" }] },
    ];
    const { status, text } = await send(
      signed(
        JSON.stringify({
          type: 2,
          channel: { id: "a-channel" },
          data: { type: 1, name: "watch", options },
        }),
      ),
    );
    assert.strictEqual(status, 200);
    assert.include(text, "An unknown error occurred.");
  });

  it("can be 128 KB and not one byte more", async () => {
    const largest = PING.padEnd(128 * 1024);
    assert.strictEqual((await send(signed(largest))).status, 200);
    for (const body of [
      `${largest} `,
      new Blob([`${largest} `]).stream(),
    ] as const) {
      const { status, text } = await send({
        method: "POST",
        body,
        duplex: "half",
      } as RequestInit);
      assert.strictEqual(status, 413);
      assert.deepStrictEqual(JSON.parse(text), {
        code: "RequestTooLarge",
        message: "This request is too large.",
      });
    }
  });
});

it("someone who comes to look sees that it works", async () => {
  assert.deepInclude(await send({}), { status: 200, text: "Operational🔥" });
});
