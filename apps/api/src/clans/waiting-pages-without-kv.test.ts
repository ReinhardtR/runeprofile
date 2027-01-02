import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insertLook, insertMember } from "../testing/rows.ts";
import { TestLayer, World } from "../testing/world.ts";
import { ClanPages } from "./clan-pages.ts";

it.effect("tells of every waiting page when KV can't be written", () =>
  Effect.gen(function* () {
    const world = yield* World;
    const sql = yield* SqlClient.SqlClient;
    const pages = yield* ClanPages;
    yield* insertMember("Owner", { clanRank: 126 });
    yield* insertMember("Deputy", { clanRank: 125 });
    yield* insertLook("Owner", { status: "pending" });
    yield* insertLook("Deputy", { clanName: "Other", status: "pending" });
    yield* sql`
      update clan_looks set updated_at = now() - interval '6 minutes'
    `;
    world.kv.set = () => {
      throw new Error("limit reached");
    };

    yield* Effect.exit(pages.tellOfWaiting);
    yield* Effect.exit(pages.tellOfWaiting);
    const clans = world.news.map(({ fields }) => fields[0]?.value);
    assert.sameMembers([...new Set(clans)], ["The Pax", "Other"]);
  }).pipe(Effect.provide(TestLayer)),
);
