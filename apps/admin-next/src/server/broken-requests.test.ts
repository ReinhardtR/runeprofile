import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";

import { TOKEN_HEADER } from "../access/check-access.ts";
import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { SITE, type Worker, withWorker } from "../testing/worker.ts";

const post = (
  { send, token }: Worker["Service"],
  path: string,
  body: unknown,
) =>
  send(
    new Request(`${SITE}/api${path}`, {
      method: "POST",
      headers: {
        [TOKEN_HEADER]: token,
        origin: SITE,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a request that can't be right", () => {
  it.live("is refused when a text in it has a zero byte", () =>
    withWorker((worker) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        const accountId = accountIdOf("Alice");
        for (const [path, body] of [
          ["/accounts/find", { username: "Alice\0" }],
          ["/accounts/search", { term: "\\\0", limit: 9 }],
          ["/accounts/update", { accountId, changes: { clanName: "\0" } }],
          ["/items/list", { accountId: `${accountId}\0` }],
          ["/api-keys/create", { id: uuid(1), name: "a\0", tier: "partner" }],
          [
            "/activities/create",
            {
              accountId,
              id: uuid(1),
              activity: { type: "level_up", data: { name: "\0", level: 3 } },
              createdAt: "2026-01-01 00:00:00",
            },
          ],
        ] as const) {
          const { status } = yield* post(worker, path, body);
          assert.strictEqual(status, 400, path);
        }
        const { status } = yield* post(worker, "/accounts/search", {
          term: "\\u0000",
          limit: 9,
        });
        assert.strictEqual(status, 200);
      }),
    ),
  );

  it.live("is refused when a name can't be the name of a file", () =>
    withWorker((worker) =>
      Effect.gen(function* () {
        const long = "a".repeat(5000);
        const { status } = yield* post(worker, "/models/find", {
          username: long,
          kind: "player",
        });
        assert.strictEqual(status, 400);
        const byId = yield* post(worker, "/discrepancies/find", {
          accountId: long,
        });
        assert.strictEqual(byId.status, 400);
        const face = yield* worker.send(
          new Request(`${SITE}/api/models/%00/face`, {
            headers: { [TOKEN_HEADER]: worker.token },
          }),
        );
        assert.strictEqual(face.status, 400);
      }),
    ),
  );
});

it.live("what breaks is logged as JSON, by the gate too", () =>
  withWorker(
    (worker) =>
      Effect.gen(function* () {
        const lines = new Array<unknown>();
        for (const name of ["log", "error", "warn", "info", "debug"] as const) {
          vi.spyOn(console, name).mockImplementation((...parts) => {
            lines.push(...parts);
          });
        }
        const { status } = yield* post(worker, "/accounts/search", {
          term: "Alice",
          limit: 9,
        });
        assert.strictEqual(status, 500);
        const messages = lines.map(
          (line) => JSON.parse(String(line)).message as unknown,
        );
        assert.include(messages.flat(), "A request broke");
      }),
    {
      env: {
        HYPERDRIVE: {
          connectionString: "postgresql://nobody:nobody@127.0.0.1:1/nothing",
        },
      },
    },
  ),
);
