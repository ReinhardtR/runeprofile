import { assert, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { ActivityType } from "@runeprofile/domain/activity";

import { TestLayer } from "../world.ts";
import { makeUpPlayers } from "./players.ts";

/** Nothing adds the other one anymore. */
const NEW_TYPES = ActivityType.literals.filter(
  (type) => type !== "combat_achievement_tier_completed",
);

it.effect("the made-up players do everything we show", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`create table local_clock (now timestamptz)`;
    yield* makeUpPlayers;

    const found = yield* sql<{ readonly type: ActivityType }>`
      select distinct type from activities
    `;
    const types = found.map(({ type }) => type);
    assert.deepStrictEqual(Array.difference(NEW_TYPES, types), []);
  }).pipe(Effect.provide(TestLayer)),
);
