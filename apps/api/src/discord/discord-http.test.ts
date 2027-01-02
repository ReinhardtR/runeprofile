import { assert, describe, it, vi } from "vitest";

import {
  type Init,
  NO_DATABASE,
  startApi,
} from "../recordings/testing/whole-api.ts";
import { signLikeDiscord } from "../recordings/testing/world.ts";

const ask = startApi(NO_DATABASE);

const send = async (init: Init) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  log.mockClear();
  const { status, text } = await ask("/discord", init);
  return { status, text, line: log.mock.calls[0]?.[0] };
};

const signed = (body: string) => ({
  method: "POST",
  body,
  headers: signLikeDiscord(body),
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
    const { status, text } = await send(signed('{"type":6}'));
    assert.strictEqual(status, 400);
    assert.include(text, "UnknownInteraction");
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
    assert.deepStrictEqual(JSON.parse(text).data.allowed_mentions, {
      parse: [],
    });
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
      });
      assert.strictEqual(status, 413);
      assert.deepStrictEqual(JSON.parse(text), {
        code: "RequestTooLarge",
        message: "This request is too large.",
      });
    }
  });
});
