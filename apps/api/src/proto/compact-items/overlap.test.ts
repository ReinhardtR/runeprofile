import { sql } from "drizzle-orm";
import { spawn } from "node:child_process";
import { expect, test } from "vitest";

import { Database, drizzle } from "@runeprofile/db";

import { increaseItems, saveItems } from "./player-items";
import { DIFFERENCES, randomWrite } from "./random-write";

// Real Postgres and the production driver: see overlap.sh.
const url = process.env.OVERLAP_URL;
const connect = () => drizzle({ connectionString: url! }, {}, { max: 40 });

test.skipIf(!url)(
  "overlapping writes of every kind, while copying",
  { timeout: 300_000 },
  async () => {
    const db = connect();
    const ids = (
      await db.execute(sql`select id from accounts order by id`)
    ).map((r) => r.id as string);
    let done = false,
      writes = 0,
      increases = 0,
      slowest = 0;
    const errors: string[] = [],
      wrongAnswers: unknown[] = [];

    const worker = async () => {
      while (!done) {
        // Half of the writes go to 10 players, so they overlap all the time.
        const id =
          ids[
            Math.floor(Math.random() * (Math.random() < 0.5 ? 10 : ids.length))
          ]!;
        const start = Date.now();
        try {
          await db.transaction(async (tx) => {
            await tx.execute(
              sql`update accounts set updated_at = now() where id = ${id}`,
            );
            const applied = await randomWrite(
              tx as unknown as Database,
              id,
              300,
            );
            if (!applied) return;
            increases++;
            // Until a player is copied, their loot increases have nothing to add to.
            const copied = await tx.execute(
              sql`select 1 from copied where id = ${id}`,
            );
            if (
              copied.length &&
              JSON.stringify(applied.old) !== JSON.stringify(applied.new)
            )
              wrongAnswers.push(applied);
          });
          writes++;
          slowest = Math.max(slowest, Date.now() - start);
        } catch (e) {
          errors.push(String((e as Error).cause ?? e));
        }
      }
    };

    const workers = Array.from({ length: 30 }, worker);
    await new Promise((r) => setTimeout(r, 300));
    const exit = await new Promise((r) =>
      spawn("bash", [`${__dirname}/copy-items.sh`, "copy"], {
        stdio: "inherit",
        env: { ...process.env, DATABASE_URL: url },
      }).on("close", r),
    );
    await db.execute(sql`insert into copied select id from accounts`);
    await new Promise((r) => setTimeout(r, 5000));
    done = true;
    await Promise.all(workers);
    const differences = (await db.execute(sql.raw(DIFFERENCES))).length;
    console.log(
      JSON.stringify({
        writes,
        increases,
        slowestMs: slowest,
        errors: errors.length,
        first: errors[0],
        wrongAnswers: wrongAnswers.length,
        differences,
      }),
    );
    expect({ exit, errors, wrongAnswers, differences }).toEqual({
      exit: 0,
      errors: [],
      wrongAnswers: [],
      differences: 0,
    });
  },
);

// The admin app doesn't lock the account first. The merge itself must hold up.
test.skipIf(!url)(
  "nothing gets lost without the account lock",
  { timeout: 300_000 },
  async () => {
    const db = connect();
    const [{ id }] = (await db.execute(
      sql`select max(id) as id from accounts`,
    )) as unknown as [{ id: string }];
    await db.execute(sql`delete from player_items where account_id = ${id}`);
    // 200 first writes at once: one creates the row, the others must join it.
    await Promise.all(
      Array.from({ length: 200 }, (_, i) =>
        saveItems(db, id, [{ id: i + 1, quantity: 1 }], false),
      ),
    );
    await Promise.all(
      Array.from({ length: 2000 }, (_, i) =>
        i % 2
          ? increaseItems(db, id, [{ id: 1, delta: 1, cap: 65535 }])
          : saveItems(db, id, [{ id: 1000 + i, quantity: 1 }], false),
      ),
    );
    const [row] = await db.execute(
      sql`select cardinality(ids) as items, quantities[1] as first from player_items where account_id = ${id}`,
    );
    expect(row).toEqual({ items: 1200, first: 1001 });
  },
);
