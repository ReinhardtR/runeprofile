import { Effect } from "effect";
import { assert, describe, it, vi } from "vitest";

import * as App from "./app.ts";
import type { Jobs } from "./jobs.ts";
import { Background } from "./platform/background.ts";
import { ID } from "./recordings/testing/seed.ts";
import {
  type Init,
  NO_DATABASE,
  startApi,
} from "./recordings/testing/whole-api.ts";
import { envOf, keepInEdgeCache } from "./recordings/testing/world.ts";

const ask = startApi(NO_DATABASE);

const send = async (path: string, init?: Init) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  log.mockClear();
  error.mockClear();
  const { text, ...answer } = await ask(path, init);
  return {
    ...answer,
    body: text.startsWith("{") ? JSON.parse(text) : null,
    lines: log.mock.calls.map(([line]) => line),
    errors: error.mock.calls,
  };
};

describe("when we fail", () => {
  it("says so in the shape of the site", async () => {
    const { status, body } = await send("/clans/nobody");
    assert.strictEqual(status, 500);
    assert.deepStrictEqual(body, {
      code: "UnexpectedError",
      message: "Something unexpected went wrong.",
    });
  });

  it("says so in the shape of the public API", async () => {
    const { status, body } = await send("/v1/clans/nobody");
    assert.strictEqual(status, 500);
    assert.deepStrictEqual(body, {
      code: "INTERNAL_ERROR",
      error: "Something unexpected went wrong",
    });
  });

  it("logs what it was, on the line of the request", async () => {
    const { lines, errors } = await send("/clans/nobody", {
      headers: { "cf-ray": "a-ray" },
    });
    assert.lengthOf(errors, 1);
    assert.nestedPropertyVal(errors[0]?.[0], "annotations.ray", "a-ray");
    assert.strictEqual(lines[0].ray, "a-ray");
    assert.lengthOf(lines, 1);
    assert.deepInclude(lines[0], {
      event: "http_request",
      method: "GET",
      path: "/clans/nobody",
      route: "/clans/:name",
      clan_name: "nobody",
      status: 500,
      sample_rate: 1,
    });
    assert.include(lines[0].error_message, "ECONNREFUSED");
  });
});

/** These had other fields, or cursors that only the public API still reads. */
describe("what the API before this one kept in the edge cache", () => {
  for (const [name, path] of [
    ["group", "/groups/example"],
    ["example-clan-v2", "/metrics/example-clan"],
    ["profile-search", "/profiles?q=example"],
    ["clan-activities", "/clans/example/activities"],
  ] as const) {
    it(`isn't read: ${name}`, async () => {
      keepInEdgeCache(name, path);
      // There is no database to get a new answer from.
      assert.strictEqual((await send(path)).status, 500);
    });
  }
});

describe("what Postgres can't read", () => {
  for (const path of [
    "/clans/%00",
    "/v1/clans/%00",
    "/profiles?q=%00",
    "/v1/clans/x/activities?from=0000-01-01",
    "/v1/clans/x/activities?to=%2B012000-01-01T00:00:00Z",
  ]) {
    it(`is refused: ${path}`, async () => {
      assert.strictEqual((await send(path)).status, 400);
    });
  }
});

describe("numbers that would break the page of a clan", () => {
  const post = (path: string, body: object) =>
    send(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: ID.alice, ...body }),
    });

  it("are refused as a rank", async () => {
    const { status, body } = await post("/profiles", {
      username: "Example",
      accountType: 0,
      items: {},
      quests: {},
      skills: {},
      clan: { name: "The Pax", rank: -2_147_483_648, icon: 1, title: "" },
    });
    assert.strictEqual(status, 400);
    assert.nestedPropertyVal(body, "issues[0].path[1]", "rank");
  });

  it.each([1.7e308, -1])(
    "are refused as the value of a drop: %d",
    async (value) => {
      const { status } = await post("/profiles/activities", {
        activities: [{ type: "valuable_drop", data: { itemId: 4151, value } }],
      });
      assert.strictEqual(status, 400);
    },
  );
});

it("turns down a body of over 32 KB", async () => {
  const body = JSON.stringify({
    usernames: ["Example"],
    leaderboard: "normal",
  });
  const ask = (size: number) =>
    send("/hiscores/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body.padEnd(size),
    });
  assert.strictEqual((await ask(32 * 1024)).status, 200);
  assert.strictEqual((await ask(32 * 1024 + 1)).status, 413);
});

it("only runs the script on the docs page that we looked at", async () => {
  const { text } = await ask("/v1/docs");
  const scripts = [...text.matchAll(/<script src=[^>]*>/g)].map(([tag]) => tag);
  assert.lengthOf(scripts, 1);
  assert.match(scripts.join(), /api-reference@\d+\.\d+\.\d+\//);
  assert.match(scripts.join(), / integrity="sha384-[\w+/]{64}"/);
  assert.include(scripts.join(), ' crossorigin="anonymous"');
});

describe("a path that isn't exactly ours", () => {
  for (const path of [
    "/v1/docs/",
    "/v1//docs",
    "/V1/docs",
    "/v1/docs;x",
    "/clans/a/nope",
  ]) {
    it(`doesn't exist: ${path}`, async () => {
      assert.strictEqual((await send(path)).status, 404);
    });
  }

  it("can be encoded", async () => {
    assert.strictEqual((await send("/v1/%64ocs")).status, 200);
  });

  it("can have a name that is too long", async () => {
    const { status, body } = await send(`/clans/${"a".repeat(5000)}`);
    assert.strictEqual(status, 400);
    assert.deepInclude(body, { name: "ZodError" });
  });
});

it("goes on when the visitor leaves", async () => {
  assert.isTrue((await send("/clans/nobody")).isKeptAlive);
});

it("says how long an answer keeps, also to who only asks for that", async () => {
  for (const method of ["GET", "HEAD"]) {
    const { headers } = await send("/v1/drop-rates/12922", { method });
    assert.strictEqual(headers.get("cache-control"), "public, max-age=3600");
  }
});

describe("the log", () => {
  it("has what is wrong with a request, but no secrets", async () => {
    const { lines } = await send("/clans/nobody?limit=1000");
    assert.deepInclude(lines[0], { status: 400, invalid: "Query" });
    assert.strictEqual(lines[0].issues[0].path, "limit");
    assert.notInclude(JSON.stringify(lines), ID.alice);
  });

  it("never says where a visitor is", async () => {
    const { lines } = await send("/clans/nobody", {
      headers: { "cf-connecting-ip": "192.0.2.1", "cf-ipcountry": "NL" },
    });
    const line = JSON.stringify(lines);
    assert.notInclude(line, "192.0.2.1");
    assert.notInclude(line, "NL");
  });

  it("leaves out most of the fast reads that went well", async () => {
    const random = vi.spyOn(Math, "random");
    random.mockReturnValue(0.5);
    assert.lengthOf((await send("/v1/docs")).lines, 0);
    random.mockReturnValue(0.01);
    const { lines } = await send("/v1/docs");
    assert.deepInclude(lines[0], { status: 200, sample_rate: 0.05 });
    random.mockRestore();
  });
});

describe("a cron", () => {
  const run = async (cron: string, jobs: Jobs) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    error.mockClear();
    await App.make(envOf(NO_DATABASE), jobs).scheduled({ cron });
    return error.mock.calls.map(([line]) => line);
  };

  it("runs all of its jobs, and waits for what they start", async () => {
    const done: Array<string> = [];
    const errors = await run("0 * * * *", {
      "0 * * * *": [
        { what: "The first", run: Effect.die("broken") },
        {
          what: "The second",
          run: Background.use((background) =>
            background.run(
              "Telling",
              Effect.sync(() => done.push("told")).pipe(
                Effect.delay("10 millis"),
              ),
            ),
          ),
        },
      ],
    });
    assert.deepStrictEqual(done, ["told"]);
    assert.lengthOf(errors, 1);
    assert.include(errors[0].message, "The first failed");
    assert.nestedPropertyVal(errors[0], "annotations.cron", "0 * * * *");
  });

  it("without jobs is logged", async () => {
    assert.lengthOf(await run("1 1 1 1 1", {}), 1);
  });
});
