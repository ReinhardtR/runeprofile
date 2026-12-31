import { afterAll, assert, beforeAll, it, vi } from "vitest";

import * as App from "../app.ts";
import { envOf, standIn } from "../recordings/testing/world.ts";

beforeAll(standIn);
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("doesn't keep an empty answer of the hiscores", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fetch = vi.fn(async () => new Response(""));
  vi.stubGlobal("fetch", fetch);
  const app = App.make(envOf("postgresql://nobody@127.0.0.1:1/none"));
  const ask = async () => {
    const work: Array<Promise<unknown>> = [];
    const { status } = await app.fetch(
      new Request(
        "https://api.runeprofile.com/hiscores/normal/Example",
      ) as Request<unknown, IncomingRequestCfProperties>,
      { waitUntil: (promise) => void work.push(promise) },
    );
    await Promise.all(work);
    return status;
  };

  assert.deepStrictEqual([await ask(), await ask()], [500, 500]);
  assert.strictEqual(fetch.mock.calls.length, 2);
});
