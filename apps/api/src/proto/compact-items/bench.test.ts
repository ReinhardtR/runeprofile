import { SQL, sql } from "drizzle-orm";
import { writeFileSync } from "node:fs";
import { test } from "vitest";

import { Database, drizzle } from "@runeprofile/db";

import { oldIncrease, oldSave } from "./old-items";
import { increaseItems, saveItems } from "./player-items";

// Reads and writes of every format, for players with 10, 200 and 1,200 items.
// Needs seed.sql and formats.sql: PGURL=... npx vitest run src/proto/compact-items/bench.test.ts

const COHORTS = { 10: [1, 300], 200: [301, 600], 1200: [601, 900] } as const;
const WRITES_PER_PLAYER = 20;

type Item = { id: number; quantity: number };
type Delta = { id: number; delta: number; cap: number };
type Format = {
  tables: string[];
  all: (id: string) => SQL;
  page: (id: string, ids: number[]) => SQL;
  save: (db: Database, id: string, items: Item[]) => Promise<unknown>;
  increase: (db: Database, id: string, deltas: Delta[]) => Promise<unknown>;
};

const ints = (v: number[]) => sql`${`{${v.join(",")}}`}::int[]`;
const slim = (id: string) =>
  sql`(select number from account_numbers where account_id = ${id})`;

const formats: Record<string, Format> = {
  current: {
    tables: ["items"],
    // How drizzle reads it with a profile: as one json value.
    all: (id) =>
      sql`select json_agg(json_build_array(id, quantity, created_at)) from items where account_id = ${id}`,
    page: (id, ids) =>
      sql`select id, quantity from items where account_id = ${id} and id in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `,
      )})`,
    save: (db, id, items) => oldSave(db, id, items, false),
    increase: (db, id, deltas) => oldIncrease(db, id, deltas),
  },
  slim: {
    tables: ["items_slim", "account_numbers"],
    all: (id) =>
      sql`select json_agg(json_build_array(id, quantity, created_at)) from items_slim where account = ${slim(id)}`,
    page: (id, ids) =>
      sql`select id, quantity from items_slim where account = ${slim(id)} and id = any(${ints(ids)})`,
    save: (db, id, items) =>
      db.execute(sql`
        insert into items_slim (account, id, quantity)
        select ${slim(id)}, * from unnest(${ints(items.map((i) => i.id))}, ${ints(items.map((i) => i.quantity))})
        on conflict (account, id) do update set quantity = greatest(items_slim.quantity, excluded.quantity)`),
    increase: (db, id, deltas) =>
      db.execute(sql`
        update items_slim s set quantity = least(s.quantity + d.delta, greatest(s.quantity, d.cap))
        from unnest(${ints(deltas.map((d) => d.id))}, ${ints(deltas.map((d) => d.delta))}, ${ints(deltas.map((d) => d.cap))}) d(id, delta, cap)
        where s.account = ${slim(id)} and s.id = d.id and s.quantity > 0 returning s.id, s.quantity`),
  },
  arrays: {
    tables: ["player_items"],
    all: (id) =>
      sql`select json_build_array(ids, quantities, logged_at) from player_items where account_id = ${id}`,
    page: (id, ids) =>
      sql`select s.* from player_items, unnest(ids, quantities) s(id, quantity) where account_id = ${id} and s.id = any(${ints(ids)})`,
    save: (db, id, items) => saveItems(db, id, items, false),
    increase: (db, id, deltas) => increaseItems(db, id, deltas),
  },
  jsonb: {
    tables: ["player_items_json"],
    all: (id) =>
      sql`select json_build_array(quantities, logged_at) from player_items_json where account_id = ${id}`,
    page: (id, ids) =>
      sql`select i, (quantities->>i::text)::int from player_items_json, unnest(${ints(ids)}) i where account_id = ${id} and quantities ? i::text`,
    save: (db, id, items) =>
      db.execute(sql`
        insert into player_items_json as p
        select ${id}, jsonb_object_agg(id, quantity), jsonb_object_agg(id, (extract(epoch from now()) * 1000000)::bigint)
        from unnest(${ints(items.map((i) => i.id))}, ${ints(items.map((i) => i.quantity))}) n(id, quantity)
        on conflict (account_id) do update set
          quantities = p.quantities || (
            select jsonb_object_agg(key, greatest(value::int, (p.quantities->key)::int)) from jsonb_each(excluded.quantities)),
          logged_at = excluded.logged_at || p.logged_at`),
    increase: (db, id, deltas) =>
      db.execute(sql`
        update player_items_json p set quantities = p.quantities || (
          select coalesce(jsonb_object_agg(id, least(q + delta, greatest(q, cap))), '{}')
          from (select *, (p.quantities->id::text)::int as q
            from unnest(${ints(deltas.map((d) => d.id))}, ${ints(deltas.map((d) => d.delta))}, ${ints(deltas.map((d) => d.cap))}) d(id, delta, cap)) d
          where q > 0)
        where account_id = ${id}
        returning (select json_object_agg(id, p.quantities->id::text) from unnest(${ints(deltas.map((d) => d.id))}) id)`),
  },
};

const random = (max: number) => Math.floor(Math.random() * max);
const some = (from: number[], n: number) =>
  Array.from(
    new Set(Array.from({ length: n }, () => from[random(from.length)]!)),
  );

test.skipIf(!process.env.PGURL)("bench", { timeout: 1_800_000 }, async () => {
  const db = drizzle({ connectionString: process.env.PGURL! }, {}, { max: 1 });
  const number = async (query: SQL) => {
    const [row] = await db.execute(query);
    return Number(Object.values(row!)[0]);
  };
  const catalog = (await db.execute(sql`select id from catalog`)).map(
    (r) => r.id as number,
  );
  const results: Record<string, unknown>[] = [];

  const pages = (query: SQL) =>
    db
      .execute(sql`explain (analyze, buffers, format json) ${query}`)
      .then((rows) => {
        const plan = (
          rows[0]!["QUERY PLAN"] as { Plan: Record<string, number> }[]
        )[0]!.Plan;
        return plan["Shared Hit Blocks"]! + plan["Shared Read Blocks"]!;
      });

  for (const [count, [from, to]] of Object.entries(COHORTS)) {
    const accounts = (
      await db.execute(sql`select s.account_id as id, p.ids from sizes s join player_items p using (account_id)
        where player between ${from} and ${to} order by player`)
    ).map((r) => ({
      id: r.id as string,
      ids: (r.ids as unknown as string).slice(1, -1).split(",").map(Number),
    }));

    for (const [name, format] of Object.entries(formats)) {
      const read = async (query: (a: (typeof accounts)[number]) => SQL) => {
        for (const a of accounts) await db.execute(query(a)); // warm
        const start = performance.now();
        for (const a of accounts) await db.execute(query(a));
        const ms = (performance.now() - start) / accounts.length;
        let blocks = 0;
        for (const a of accounts) blocks += await pages(query(a));
        return { ms, blocks: blocks / accounts.length };
      };
      const all = await read((a) => format.all(a.id));
      const page = await read((a) => format.page(a.id, some(catalog, 25)));

      const write = async (
        run: (a: (typeof accounts)[number]) => Promise<unknown>,
      ) => {
        const wal = sql`select pg_wal_lsn_diff(pg_current_wal_insert_lsn(), '0/0')`;
        const size = sql.join(
          format.tables.map((t) => sql`pg_total_relation_size(${t}::regclass)`),
          sql` + `,
        );
        for (const t of format.tables)
          await db.execute(sql`vacuum full ${sql.raw(t)}`);
        await db.execute(sql`checkpoint`);
        // Past the first full page images, which hit every format once a checkpoint.
        for (const a of accounts) await run(a);
        const before = [
          await number(wal),
          await number(sql`select ${size}`),
        ] as const;
        const start = performance.now();
        for (let i = 0; i < WRITES_PER_PLAYER; i++)
          for (const a of accounts) await run(a);
        const n = accounts.length * WRITES_PER_PLAYER;
        const ms = (performance.now() - start) / n;
        return {
          ms,
          walKb: ((await number(wal)) - before[0]) / n / 1024,
          deadKb: ((await number(sql`select ${size}`)) - before[1]) / n / 1024,
        };
      };
      // One item that may be new and two that are already there.
      const sync = await write((a) =>
        format.save(
          db,
          a.id,
          [...new Set([...some(catalog, 1), ...some(a.ids, 2)])].map((id) => ({
            id,
            quantity: 1 + random(400),
          })),
        ),
      );
      const loot = await write((a) =>
        format.increase(
          db,
          a.id,
          some(a.ids, 2).map((id) => ({ id, delta: 1, cap: 65535 })),
        ),
      );

      const round = (n: number) => Math.round(n * 100) / 100;
      results.push({
        items: Number(count),
        format: name,
        "read all ms": round(all.ms),
        "read all 8k blocks": round(all.blocks),
        "page ms": round(page.ms),
        "page blocks": round(page.blocks),
        "sync ms": round(sync.ms),
        "sync WAL kB": round(sync.walKb),
        "sync growth kB": round(sync.deadKb),
        "loot ms": round(loot.ms),
        "loot WAL kB": round(loot.walKb),
        "loot growth kB": round(loot.deadKb),
      });
    }
  }
  console.table(results);
  writeFileSync(process.env.OUT!, JSON.stringify(results, null, 1));
});
