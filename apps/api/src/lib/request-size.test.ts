import { expect, test, vi } from "vitest";
import { z } from "zod";

import { COLLECTION_LOG_ITEMS, QUESTS, SKILLS } from "@runeprofile/runescape";

import { MAX_CLAN_PAGE_BYTES } from "~/lib/clan/clan-images";
import { RuneProfileRequestTooLargeError } from "~/lib/errors";
import { errorHandler, newRouter } from "~/lib/helpers";
import { MAX_MODELS_BYTES } from "~/lib/models/uploads";
import { requestSizeLimit } from "~/lib/request-size";
import { validator } from "~/lib/validation";

const KB = 1024;

vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "log").mockImplementation(() => {});

const app = newRouter()
  .onError(errorHandler)
  .use(requestSizeLimit)
  .post(
    "/list",
    validator("json", z.object({ list: z.array(z.string()) })),
    (c) => c.text("ok"),
  )
  .post("*", async (c) =>
    c.text(String((await c.req.arrayBuffer()).byteLength)),
  );

/** With the size up front, as clients send it, or only the bytes themselves. */
async function send(path: string, size: number, hasLength: boolean) {
  const response = await app.request(path, {
    method: "POST",
    ...(hasLength
      ? { body: "a".repeat(size), headers: { "content-length": String(size) } }
      : {
          body: new Blob(["a".repeat(size)]).stream(),
          duplex: "half" as const,
        }),
  });
  return { status: response.status, body: await response.text() };
}

test.each([
  ["/profiles/activities", 32 * KB],
  ["/profiles/boss-records", 32 * KB],
  ["/profiles", 128 * KB],
  ["/discord", 128 * KB],
  ["/patreon/webhook", 128 * KB],
  ["/profiles/models", MAX_MODELS_BYTES],
  ["/customize/clan", MAX_CLAN_PAGE_BYTES],
])("%s takes %i bytes and not one more", async (path, max) => {
  for (const hasLength of [true, false]) {
    const fits = await send(path, max, hasLength);
    expect(fits).toEqual({ status: 200, body: String(max) });

    const tooLarge = await send(path, max + 1, hasLength);
    expect(tooLarge.status).toBe(413);
    expect(JSON.parse(tooLarge.body)).toEqual({
      code: RuneProfileRequestTooLargeError.code,
      message: RuneProfileRequestTooLargeError.message,
    });
  }
});

test("a sync with every item, quest and skill fits twice", () => {
  const each = (keys: (string | number)[], value: number) =>
    Object.fromEntries(keys.map((key) => [key, value]));
  const items = each(Object.keys(COLLECTION_LOG_ITEMS), 65_535);
  const body = JSON.stringify({
    items,
    itemDeltas: items,
    quests: each(
      QUESTS.map((quest) => quest.id),
      2,
    ),
    skills: each([...SKILLS], 200_000_000),
  });
  expect(body.length).toBeGreaterThan(30 * KB);
  expect(body.length * 2).toBeLessThan(128 * KB);
});

test("a bad list is answered with its first problems, not all of them", async () => {
  const response = await app.request("/list", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ list: Array(10_000).fill(0) }),
  });
  expect(response.status).toBe(400);
  const answer = (await response.json()) as { name: string; issues: unknown[] };
  expect(answer.name).toBe("ZodError");
  expect(answer.issues).toHaveLength(10);
});
