import { assert, it } from "@effect/vitest";
import { Effect, Redacted, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { type Socket, connect, createServer } from "node:net";

import { Database } from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import * as App from "../app.ts";
import { envOf, standIn } from "../recordings/testing/world.ts";
import { ME } from "../testing/world.ts";

const WHIP = 4151;

const Failure = Schema.Struct({ code: Schema.optional(Schema.String) });

/** Sends a sync like the plugin does. */
const send = Effect.fnUntraced(function* (url: string, body: object) {
  const app = App.make(envOf(url));
  const { status, text } = yield* Effect.promise(async () => {
    const background: Array<Promise<unknown>> = [];
    const response = await app.fetch(
      new Request("https://api.runeprofile.com/profiles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: ME,
          username: "Me",
          accountType: 0,
          items: {},
          quests: {},
          skills: { Attack: 1_000_000 },
          killCounts: { zulrah: 5 },
          ...body,
        }),
      }),
      { waitUntil: (work) => void background.push(work) },
    );
    await Promise.all(background);
    return { status: response.status, text: await response.text() };
  });
  if (status < 500) return { isDone: true, mayHaveArrived: true };
  const { code } = yield* Schema.decodeEffect(Schema.fromJsonString(Failure))(
    text,
  );
  // `RuneProfileApiClient.mayHaveArrived`: our own errors have a code.
  return { isDone: false, mayHaveArrived: code === undefined };
});

/** What can happen to the answer to a COMMIT. */
type Loss = "goes silent" | "drops";

/** A way to the database that can lose the answer to a COMMIT. */
const unreliable = (target: string) =>
  Effect.acquireRelease(
    Effect.callback<{
      url: string;
      loseNext: (loss: Loss) => void;
      close: () => void;
    }>((resume) => {
      const { hostname, port } = new URL(target);
      const sockets = new Set<Socket>();
      let next: Loss | null = null;
      const server = createServer((near) => {
        const far = connect(Number(port), hostname);
        let loss: Loss | null = null;
        near.on("data", (bytes) => {
          if (next !== null && bytes.includes("COMMIT")) {
            [loss, next] = [next, null];
          }
          far.write(bytes);
        });
        far.on("data", (bytes) => {
          if (loss === null) near.write(bytes);
          if (loss === "drops") near.destroy();
        });
        for (const [from, to] of [
          [near, far],
          [far, near],
        ] as const) {
          sockets.add(from);
          from.on("error", () => to.destroy());
          from.on("close", () => to.destroy());
        }
      });
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const url = new URL(target);
        url.hostname = "127.0.0.1";
        if (address !== null && typeof address === "object") {
          url.port = String(address.port);
        }
        resume(
          Effect.succeed({
            url: url.href,
            loseNext: (loss) => {
              next = loss;
            },
            close: () => {
              for (const socket of sockets) socket.destroy();
              server.close();
            },
          }),
        );
      });
    }),
    ({ close }) => Effect.sync(close),
  );

it.effect.each<Loss>(["goes silent", "drops"])(
  "counts loot once when the database %s while it saves a sync",
  (loss) =>
    Effect.gen(function* () {
      const direct = yield* Postgres.url;
      const database = yield* unreliable(direct);
      standIn();
      yield* send(database.url, { items: { [WHIP]: 5 } });

      const loot = { itemDeltas: { [WHIP]: 2 } };
      database.loseNext(loss);
      const answer = yield* send(database.url, loot);
      // `CollectionLogItems.onSyncFailed`
      if (!answer.isDone && !answer.mayHaveArrived) {
        yield* send(database.url, loot);
      }

      const [saved] = yield* Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`
          select quantities from player_items where account_id = ${ME}
        `,
      ).pipe(Effect.provide(Database.layer(Redacted.make(direct))));
      assert.deepStrictEqual(saved, { quantities: [7] });
    }),
  30_000,
);
